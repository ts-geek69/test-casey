import 'dotenv/config';
import app from './app';
import { env } from './config/env';
import logger from './utils/logger';

app.listen(env.PORT, () => {
    logger.info('Server started', { port: env.PORT, env: env.NODE_ENV });
});

process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled promise rejection', { reason });
    process.exit(1);
});

process.on('uncaughtException', (err: Error) => {
    logger.error('Uncaught exception', { error: err.message, stack: err.stack });
    process.exit(1);
});
