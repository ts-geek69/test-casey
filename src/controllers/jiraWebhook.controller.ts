import { Request, Response } from 'express';

import jiraService from '../services/JiraService';
import testCaseService from '../services/TestCaseGenerationService';
import fileService from '../services/FileGenerationService';
import { adfToText } from '../utils/adfToText';
import logger from '../utils/logger';
import { env } from '../config/env';
import type { JiraWebhookPayload } from '../types/jira.types';

/**
 * In-memory idempotency cache: issueKey+date → processed date string.
 * Replace with Redis / DB for production multi-instance deployments.
 */
const processedIssues = new Map<string, string>();

/**
 * POST /webhooks/jira/in-progress
 *
 * Pipeline:
 *  1. Validate webhook secret
 *  2. Extract issue key from payload
 *  3. Fetch full issue from Jira REST API
 *  4. Guard: only process "In Progress" tickets
 *  5. Idempotency check (memory + Jira attachment check)
 *  6. Generate test cases via OpenAI
 *  7. Generate XLSX file
 *  8. Upload XLSX as Jira attachment
 *  9. Add comment mentioning assignee
 * 10. Cleanup temp file
 */
export async function handleInProgress(req: Request, res: Response): Promise<void> {
    // ── 1. Validate webhook secret ──────────────────────────────────────────────
    const incomingSecret = req.headers['x-jira-webhook-secret'] as string | undefined;
    if (!incomingSecret || incomingSecret !== env.JIRA_WEBHOOK_SECRET) {
        logger.warn('Webhook secret validation failed', {
            ip: req.ip,
            hasHeader: !!incomingSecret,
        });
        res.status(401).json({ error: 'Unauthorized' });
        return;
    }

    logger.info('Webhook received', { path: req.path });

    // ── 2. Extract issue key ────────────────────────────────────────────────────
    const payload = req.body as JiraWebhookPayload;
    const rawKey = payload?.issue?.key ?? payload?.issueKey ?? payload?.key ?? null;

    if (!rawKey) {
        logger.warn('Webhook payload missing issue key', { payload });
        res.status(400).json({ error: 'Missing issue key in payload' });
        return;
    }

    const issueKey = rawKey.trim().toUpperCase();
    logger.info('Processing webhook', { issueKey });

    // ── 3. Fetch full issue from Jira ───────────────────────────────────────────
    let issue;
    try {
        issue = await jiraService.getIssue(issueKey);
    } catch (err) {
        logger.error('Failed to fetch Jira issue', {
            issueKey,
            error: (err as Error).message,
        });
        res.status(500).json({ error: 'Failed to fetch issue from Jira' });
        return;
    }

    // ── 4. Guard: only process "In Progress" ───────────────────────────────────
    const currentStatus = issue?.fields?.status?.name ?? '';
    logger.info('Issue status', { issueKey, status: currentStatus });

    if (currentStatus !== 'In Progress') {
        logger.info('Ignoring non-In-Progress status', { issueKey, status: currentStatus });
        res.status(200).json({ message: `Ignored: status is "${currentStatus}"` });
        return;
    }

    // ── 5. Extract fields ───────────────────────────────────────────────────────
    const fields = issue.fields;
    const summary = fields.summary ?? '(No title)';
    const descriptionText = adfToText(fields.description as Parameters<typeof adfToText>[0]);
    const reporterName = fields.reporter?.displayName ?? null;
    const assigneeName = fields.assignee?.displayName ?? null;
    const assigneeAccountId = fields.assignee?.accountId ?? null;
    const issueUrl = `${env.JIRA_BASE_URL}/browse/${issueKey}`;

    logger.info('Issue data extracted', {
        issueKey,
        summary,
        reporter: reporterName,
        assignee: assigneeName ?? 'unassigned',
        issueUrl,
    });

    // ── 6. Idempotency check ────────────────────────────────────────────────────
    const today = new Date().toISOString().slice(0, 10);
    const cacheKey = `${issueKey}::${today}`;

    if (processedIssues.has(cacheKey)) {
        logger.info('Duplicate webhook — already processed today', { issueKey, date: today });
        res.status(200).json({ message: 'Already processed today', issueKey });
        return;
    }

    const expectedFileName = `${issueKey}-generated-test-cases-${today}.xlsx`;
    try {
        const attachments = await jiraService.getAttachments(issueKey);
        if (attachments.some((a) => a.filename === expectedFileName)) {
            logger.info('Attachment already exists — skipping', { issueKey, expectedFileName });
            processedIssues.set(cacheKey, today);
            res.status(200).json({ message: 'Already processed', issueKey });
            return;
        }
    } catch (err) {
        logger.warn('Could not check existing attachments', {
            issueKey,
            error: (err as Error).message,
        });
    }

    // Mark in-flight to prevent concurrent duplicates
    processedIssues.set(cacheKey, today);

    // ── 7. Generate test cases via OpenAI ──────────────────────────────────────
    let testCaseResult;
    try {
        testCaseResult = await testCaseService.generateTestCases(summary, descriptionText);
    } catch (err) {
        processedIssues.delete(cacheKey);
        logger.error('OpenAI test case generation failed', {
            issueKey,
            error: (err as Error).message,
        });
        res.status(500).json({ error: 'Test case generation failed' });
        return;
    }

    const { testCases, assumptions } = testCaseResult;

    // ── 8. Generate XLSX ────────────────────────────────────────────────────────
    let xlsxResult;
    try {
        xlsxResult = await fileService.generateXlsx(issueKey, testCases, assumptions);
    } catch (err) {
        processedIssues.delete(cacheKey);
        logger.error('XLSX generation failed', { issueKey, error: (err as Error).message });
        res.status(500).json({ error: 'File generation failed' });
        return;
    }

    // ── 9. Upload attachment ────────────────────────────────────────────────────
    try {
        await jiraService.uploadAttachment(issueKey, xlsxResult.filePath, xlsxResult.fileName);
    } catch (err) {
        processedIssues.delete(cacheKey);
        logger.error('Attachment upload failed', { issueKey, error: (err as Error).message });
        fileService.cleanup(xlsxResult.filePath);
        res.status(500).json({ error: 'Attachment upload failed' });
        return;
    }

    // ── 10. Add comment ─────────────────────────────────────────────────────────
    try {
        await jiraService.addCommentWithMention(
            issueKey,
            assigneeAccountId,
            assigneeName,
            xlsxResult.fileName,
        );
    } catch (err) {
        // Non-fatal — file is already uploaded
        logger.error('Failed to add comment', { issueKey, error: (err as Error).message });
    }

    // ── 11. Cleanup ─────────────────────────────────────────────────────────────
    fileService.cleanup(xlsxResult.filePath);

    logger.info('Pipeline completed successfully', {
        issueKey,
        testCaseCount: testCases.length,
        fileName: xlsxResult.fileName,
        assignee: assigneeName ?? 'unassigned',
    });

    res.status(200).json({
        message: 'Test cases generated and attached',
        issueKey,
        testCaseCount: testCases.length,
        fileName: xlsxResult.fileName,
        assignee: assigneeName,
    });
}
