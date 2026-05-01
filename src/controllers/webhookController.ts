import { Request, Response } from 'express';

type WebhookEvent = {
    event: string;
    data: unknown;
};

// Map event types to handler functions
const eventHandlers: Record<string, (data: unknown) => void> = {
    'user.created': (data) => {
        console.log('[webhook] user.created', data);
        // TODO: handle user created event
    },
    'payment.completed': (data) => {
        console.log('[webhook] payment.completed', data);
        // TODO: handle payment completed event
    },
};

export const handleWebhook = (req: Request, res: Response): void => {
    const { event, data } = req.body as WebhookEvent;

    if (!event) {
        res.status(400).json({ error: 'Missing event field' });
        return;
    }

    const handler = eventHandlers[event];
    if (handler) {
        handler(data);
    } else {
        console.warn(`[webhook] Unhandled event type: ${event}`);
    }

    // Always acknowledge receipt quickly
    res.status(200).json({ received: true });
};
