import axios from 'axios';
import fs from 'fs';
import FormData from 'form-data';

import { env } from '../config/env';
import { withRetry } from '../utils/retry';
import logger from '../utils/logger';
import type { JiraIssue, AdfNode } from '../types/jira.types';

interface JiraAuth {
    username: string;
    password: string;
}

class JiraService {
    private readonly baseURL: string;
    private readonly auth: JiraAuth;

    constructor() {
        this.baseURL = `${env.JIRA_BASE_URL}/rest/api/3`;
        this.auth = {
            username: env.JIRA_EMAIL,
            password: env.JIRA_API_TOKEN,
        };
    }

    /**
     * Fetch full issue details from Jira REST API.
     */
    async getIssue(issueKey: string): Promise<JiraIssue> {
        logger.info('Fetching Jira issue', { issueKey });

        return withRetry(
            async () => {
                const response = await axios.get<JiraIssue>(
                    `${this.baseURL}/issue/${issueKey}`,
                    {
                        auth: this.auth,
                        headers: { Accept: 'application/json' },
                    },
                );
                return response.data;
            },
            { label: `getIssue(${issueKey})` },
        );
    }

    /**
     * Upload a file as an attachment to a Jira issue.
     */
    async uploadAttachment(
        issueKey: string,
        filePath: string,
        fileName: string,
    ): Promise<unknown> {
        logger.info('Uploading attachment to Jira', { issueKey, fileName });

        return withRetry(
            async () => {
                const form = new FormData();
                form.append('file', fs.createReadStream(filePath), {
                    filename: fileName,
                    contentType:
                        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                });

                const response = await axios.post(
                    `${this.baseURL}/issue/${issueKey}/attachments`,
                    form,
                    {
                        auth: this.auth,
                        headers: {
                            ...form.getHeaders(),
                            Accept: 'application/json',
                            'X-Atlassian-Token': 'no-check',
                        },
                    },
                );

                logger.info('Attachment uploaded successfully', { issueKey, fileName });
                return response.data;
            },
            { label: `uploadAttachment(${issueKey})` },
        );
    }

    /**
     * Add a comment to a Jira issue in ADF format, optionally mentioning the assignee.
     */
    async addCommentWithMention(
        issueKey: string,
        assigneeAccountId: string | null,
        assigneeDisplayName: string | null,
        attachmentFileName: string,
    ): Promise<unknown> {
        logger.info('Adding comment to Jira issue', { issueKey, assigneeAccountId });

        const body = assigneeAccountId
            ? this.buildMentionComment(assigneeAccountId, assigneeDisplayName, attachmentFileName)
            : this.buildPlainComment(attachmentFileName);

        return withRetry(
            async () => {
                const response = await axios.post(
                    `${this.baseURL}/issue/${issueKey}/comment`,
                    { body },
                    {
                        auth: this.auth,
                        headers: {
                            Accept: 'application/json',
                            'Content-Type': 'application/json',
                        },
                    },
                );

                logger.info('Comment added successfully', { issueKey });
                return response.data;
            },
            { label: `addComment(${issueKey})` },
        );
    }

    /**
     * Fetch existing attachments for an issue (used for idempotency checks).
     */
    async getAttachments(issueKey: string): Promise<Array<{ filename: string }>> {
        const issue = await this.getIssue(issueKey);
        return issue?.fields?.attachment ?? [];
    }

    /**
     * Fetch existing comments for an issue (used for idempotency checks).
     */
    async getComments(issueKey: string): Promise<unknown[]> {
        return withRetry(
            async () => {
                const response = await axios.get<{ comments: unknown[] }>(
                    `${this.baseURL}/issue/${issueKey}/comment`,
                    {
                        auth: this.auth,
                        headers: { Accept: 'application/json' },
                    },
                );
                return response.data?.comments ?? [];
            },
            { label: `getComments(${issueKey})` },
        );
    }

    // ── Private ADF comment builders ─────────────────────────────────────────────

    private buildMentionComment(
        accountId: string,
        displayName: string | null,
        fileName: string,
    ): AdfNode {
        return {
            type: 'doc',
            version: 1,
            content: [
                {
                    type: 'paragraph',
                    content: [
                        {
                            type: 'mention',
                            attrs: {
                                id: accountId,
                                text: `@${displayName ?? 'Assignee'}`,
                                userType: 'DEFAULT',
                            },
                        },
                        {
                            type: 'text',
                            text: ' Test cases have been generated and attached to this ticket as ',
                        },
                        {
                            type: 'text',
                            text: fileName,
                            marks: [{ type: 'strong' }],
                        },
                        {
                            type: 'text',
                            text: '.',
                        },
                    ],
                },
            ],
        };
    }

    private buildPlainComment(fileName: string): AdfNode {
        return {
            type: 'doc',
            version: 1,
            content: [
                {
                    type: 'paragraph',
                    content: [
                        {
                            type: 'text',
                            text: 'Test cases have been generated and attached to this ticket as ',
                        },
                        {
                            type: 'text',
                            text: fileName,
                            marks: [{ type: 'strong' }],
                        },
                        {
                            type: 'text',
                            text: '.',
                        },
                    ],
                },
            ],
        };
    }
}

export default new JiraService();
