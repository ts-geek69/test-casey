import express, { Request, Response, NextFunction } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import morgan from 'morgan';

import jiraWebhookRouter from './routes/jiraWebhook.routes';
import logger from './utils/logger';

const app = express();

// ── Security ─────────────────────────────────────────────────────────────────
app.use(helmet());
app.use(cors());

// ── HTTP request logging ──────────────────────────────────────────────────────
app.use(
    morgan('combined', {
        stream: { write: (msg: string) => logger.http(msg.trim()) },
    }),
);

// ── Body parsing — limit payload size for security ───────────────────────────
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// ── Routes ────────────────────────────────────────────────────────────────────
app.use('/webhooks/jira', jiraWebhookRouter);

// ── Health check ──────────────────────────────────────────────────────────────
app.get('/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ── 404 handler ───────────────────────────────────────────────────────────────
app.use((req: Request, res: Response) => {
    res.status(404).json({ error: `Route ${req.method} ${req.path} not found` });
});

// ── Global error handler ──────────────────────────────────────────────────────
app.use((err: AppError, _req: Request, res: Response, _next: NextFunction) => {
    logger.error('Unhandled error', { message: err.message, stack: err.stack });
    res.status(err.statusCode ?? 500).json({ error: 'Internal server error' });
});

interface AppError extends Error {
    statusCode?: number;
}

export default app;
