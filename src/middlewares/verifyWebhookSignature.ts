import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';

const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET ?? '';

/**
 * Verifies the HMAC-SHA256 signature sent in the `x-webhook-signature` header.
 * Expects the header value to be in the format: `sha256=<hex_digest>`
 */
export const verifyWebhookSignature = (
    req: Request,
    res: Response,
    next: NextFunction,
): void => {
    const signatureHeader = req.headers['x-webhook-signature'] as string | undefined;

    if (!signatureHeader) {
        res.status(401).json({ error: 'Missing webhook signature' });
        return;
    }

    const rawBody = (req as Request & { rawBody: Buffer }).rawBody;
    if (!rawBody) {
        res.status(400).json({ error: 'Missing raw body' });
        return;
    }

    const expected = `sha256=${crypto
        .createHmac('sha256', WEBHOOK_SECRET)
        .update(rawBody)
        .digest('hex')}`;

    const trusted = Buffer.from(expected);
    const received = Buffer.from(signatureHeader);

    // Constant-time comparison to prevent timing attacks
    if (trusted.length !== received.length || !crypto.timingSafeEqual(trusted, received)) {
        res.status(401).json({ error: 'Invalid webhook signature' });
        return;
    }

    next();
};
