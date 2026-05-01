/** Jira REST API response shapes */

export interface JiraUser {
    accountId: string;
    displayName: string;
    emailAddress?: string;
}

export interface JiraStatus {
    name: string;
    id: string;
}

export interface JiraAttachment {
    id: string;
    filename: string;
    size: number;
    mimeType: string;
    content: string;
}

export interface JiraIssueFields {
    summary: string;
    description: unknown; // ADF object
    status: JiraStatus;
    reporter: JiraUser | null;
    assignee: JiraUser | null;
    attachment: JiraAttachment[];
    priority?: { name: string };
    issuetype?: { name: string };
}

export interface JiraIssue {
    id: string;
    key: string;
    self: string;
    fields: JiraIssueFields;
}

/** Atlassian Document Format node (minimal) */
export interface AdfNode {
    type: string;
    version?: number;
    content?: AdfNode[];
    text?: string;
    attrs?: Record<string, unknown>;
    marks?: Array<{ type: string; attrs?: Record<string, unknown> }>;
}

/** Jira webhook payload shape */
export interface JiraWebhookPayload {
    issue?: {
        key?: string;
        fields?: Partial<JiraIssueFields>;
    };
    issueKey?: string;
    key?: string;
}
