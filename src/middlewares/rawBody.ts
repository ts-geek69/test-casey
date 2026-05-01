import { Request, Response, NextFunction } from 'express';

/**
 * Captures the raw request body as a Buffer and attaches it to `req.rawBody`.
 * Must be placed BEFORE express.json() for the routes that need it (e.g. webhooks).
 */
export const rawBody = (req: Request, res: Response, next: NextFunction): void => {
    let data = Buffer.alloc(0);

    req.on('data', (chunk: Buffer) => {
        data = Buffer.concat([data, chunk]);
    });

    req.on('end', () => {
        (req as Request & { rawBody: Buffer }).rawBody = data;
        // Also make the parsed JSON available for downstream handlers
        try {
            req.body = JSON.parse(data.toString('utf8'));
        } catch {
            req.body = {};
        }
        next();
    });

    req.on('error', next);
};
