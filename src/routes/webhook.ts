import { Router } from 'express';
import { handleWebhook } from '../controllers/webhookController';
import { rawBody } from '../middlewares/rawBody';
import { verifyWebhookSignature } from '../middlewares/verifyWebhookSignature';

const router = Router();

// POST /webhooks
// rawBody middleware captures the raw buffer before any JSON parsing,
// which is required for HMAC signature verification.
router.post('/', rawBody, verifyWebhookSignature, handleWebhook);

export default router;
