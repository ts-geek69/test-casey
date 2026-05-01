import { createLogger, format, transports } from 'winston';

const { combine, timestamp, printf, colorize, errors } = format;

const logFormat = printf(({ level, message, timestamp: ts, stack, ...meta }) => {
    const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
    return `${ts as string} [${level}]: ${(stack as string | undefined) ?? (message as string)}${metaStr}`;
});

const winstonLogger = createLogger({
    level: process.env.NODE_ENV === 'production' ? 'info' : 'debug',
    format: combine(
        timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
        errors({ stack: true }),
        logFormat,
    ),
    transports: [
        new transports.Console({
            format: combine(
                colorize(),
                timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
                errors({ stack: true }),
                logFormat,
            ),
        }),
    ],
});

/** Thin wrapper that adds an `http()` convenience method for morgan. */
const logger = {
    debug: (msg: string, meta?: object): void => { winstonLogger.debug(msg, meta); },
    info: (msg: string, meta?: object): void => { winstonLogger.info(msg, meta); },
    warn: (msg: string, meta?: object): void => { winstonLogger.warn(msg, meta); },
    error: (msg: string, meta?: object): void => { winstonLogger.error(msg, meta); },
    http: (msg: string): void => { winstonLogger.log('http', msg); },
    log: (level: string, msg: string, meta?: object): void => { winstonLogger.log(level, msg, meta); },
};

export default logger;
