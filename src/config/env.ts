/**
 * Centralised environment variable access.
 * Throws at startup if a required variable is missing — fail fast.
 */

function required(name: string): string {
    const value = process.env[name];
    if (!value) {
        throw new Error(`Missing required environment variable: ${name}`);
    }
    return value;
}

function optional(name: string, defaultValue = ''): string {
    return process.env[name] ?? defaultValue;
}

export const env = {
    PORT: optional('PORT', '3000'),
    NODE_ENV: optional('NODE_ENV', 'development'),

    JIRA_BASE_URL: required('JIRA_BASE_URL'),
    JIRA_EMAIL: required('JIRA_EMAIL'),
    JIRA_API_TOKEN: required('JIRA_API_TOKEN'),
    JIRA_WEBHOOK_SECRET: required('JIRA_WEBHOOK_SECRET'),

    OPENAI_API_KEY: required('OPENAI_API_KEY'),
    OPENAI_MODEL: optional('OPENAI_MODEL', 'gpt-4.1-mini'),
} as const;

export type Env = typeof env;
