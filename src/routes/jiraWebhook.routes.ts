import { Router } from 'express';
import { handleInProgress } from '../controllers/jiraWebhook.controller';

const router = Router();

/**
 * POST /webhooks/jira/in-progress
 *
 * Triggered by Jira Automation when a ticket transitions to "In Progress".
 * Validates the shared secret, generates test cases via OpenAI,
 * uploads an XLSX attachment, and comments on the ticket.
 */
router.post('/in-progress', handleInProgress);

export default router;
