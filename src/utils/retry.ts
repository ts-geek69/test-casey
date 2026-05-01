import logger from './logger';

const RETRYABLE_STATUS_CODES = new Set([429, 500, 502, 503, 504]);
const NON_RETRYABLE_STATUS_CODES = new Set([400, 401, 403, 404]);

export interface RetryOptions {
    maxRetries?: number;
    baseDelayMs?: number;
    maxDelayMs?: number;
    label?: string;
}

interface HttpError extends Error {
    response?: { status: number };
    status?: number;
}

/**
 * Executes an async function with exponential backoff retry logic.
 * Retries on: 429, 500, 502, 503, 504 and network errors.
 * Never retries: 400, 401, 403, 404.
 */
export async function withRetry<T>(
    fn: () => Promise<T>,
    {
        maxRetries = 3,
        baseDelayMs = 500,
        maxDelayMs = 10_000,
        label = 'operation',
    }: RetryOptions = {},
): Promise<T> {
    let attempt = 0;

    // eslint-disable-next-line no-constant-condition
    while (true) {
        try {
            return await fn();
        } catch (err) {
            attempt++;
            const httpErr = err as HttpError;
            const statusCode = httpErr?.response?.status ?? httpErr?.status ?? null;

            // Never retry non-retryable status codes
            if (statusCode !== null && NON_RETRYABLE_STATUS_CODES.has(statusCode)) {
                logger.warn(`${label} failed with non-retryable status ${statusCode}. Not retrying.`);
                throw err;
            }

            // Only retry known retryable codes or network errors (no status code)
            const isRetryable = statusCode === null || RETRYABLE_STATUS_CODES.has(statusCode);

            if (!isRetryable || attempt > maxRetries) {
                logger.error(`${label} failed after ${attempt} attempt(s).`, {
                    statusCode,
                    message: httpErr.message,
                });
                throw err;
            }

            // Exponential backoff with jitter
            const delay = Math.min(
                baseDelayMs * 2 ** (attempt - 1) + Math.random() * 100,
                maxDelayMs,
            );
            logger.warn(
                `${label} attempt ${attempt} failed (status: ${statusCode ?? 'network error'}). Retrying in ${Math.round(delay)}ms...`,
            );
            await sleep(delay);
        }
    }
}

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}
