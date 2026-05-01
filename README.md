# Jira-to-LLM Test Case Generation Backend

Automatically generates QA test cases when a Jira ticket moves to **In Progress**.

## How It Works

1. Jira Automation fires a webhook to `POST /webhooks/jira/in-progress`
2. Backend validates the shared secret header
3. Full issue details are fetched from the Jira REST API
4. The ticket title + description are sent to an LLM (OpenAI-compatible)
5. LLM returns structured test cases as JSON
6. An XLSX file is generated with formatted test cases
7. The file is uploaded as a Jira attachment
8. A comment mentioning the assignee is added to the ticket

---

## Project Structure

```
├── server.js                              # Entry point
├── src/
│   ├── app.js                             # Express app setup
│   ├── config/
│   │   └── env.js                         # Centralised env variable access
│   ├── routes/
│   │   └── jiraWebhook.routes.js          # Route definitions
│   ├── controllers/
│   │   └── jiraWebhook.controller.js      # Main pipeline controller
│   ├── services/
│   │   ├── JiraService.js                 # Jira REST API client
│   │   ├── TestCaseGenerationService.js   # LLM integration
│   │   └── FileGenerationService.js       # XLSX + CSV generation
│   └── utils/
│       ├── adfToText.js                   # Atlassian Document Format → plain text
│       ├── retry.js                       # Exponential backoff retry
│       └── logger.js                      # Winston structured logger
├── temp/                                  # Temporary file storage (auto-cleaned)
├── docs/
│   └── sample-webhook-payload.json        # Example Jira webhook payload
├── .env.example
└── README.md
```

---

## Setup

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

```bash
cp .env.example .env
```

Edit `.env` with your values:

```env
PORT=3000
NODE_ENV=development

JIRA_BASE_URL=https://your-domain.atlassian.net
JIRA_EMAIL=your-email@company.com
JIRA_API_TOKEN=your_jira_api_token
JIRA_WEBHOOK_SECRET=your_shared_webhook_secret

LLM_API_KEY=your_openai_api_key
LLM_MODEL=gpt-4.1-mini
```

### 3. Start the server

```bash
# Development (auto-restart on changes)
npm run dev

# Production
npm start
```

---

## Jira Automation Setup

1. Go to your Jira project → **Project Settings** → **Automation**
2. Click **Create rule**
3. **Trigger**: Issue transitioned
4. **To status**: In Progress
5. **Action**: Send web request
6. Configure the web request:
   - **URL**: `https://YOUR_BACKEND_DOMAIN/webhooks/jira/in-progress`
   - **Method**: `POST`
   - **Headers**:
     ```
     Content-Type: application/json
     x-jira-webhook-secret: YOUR_SHARED_SECRET
     ```
   - **Body** (select "Issue data" or use custom JSON):
     ```json
     {
       "issue": {
         "key": "{{issue.key}}",
         "fields": {
           "summary": "{{issue.summary}}",
           "status": { "name": "{{issue.status.name}}" },
           "description": {{issue.description}},
           "reporter": {
             "accountId": "{{issue.reporter.accountId}}",
             "displayName": "{{issue.reporter.displayName}}"
           },
           "assignee": {
             "accountId": "{{issue.assignee.accountId}}",
             "displayName": "{{issue.assignee.displayName}}"
           }
         }
       }
     }
     ```
     > **Note**: The backend will always re-fetch the full issue from the Jira API, so even a minimal payload with just `issue.key` is sufficient.
7. **Save** and **Enable** the rule
8. Test by moving a Jira ticket to **In Progress**

---

## Testing Locally

### Using ngrok

```bash
# Install ngrok: https://ngrok.com/download
ngrok http 3000
```

Use the generated HTTPS URL (e.g. `https://abc123.ngrok.io`) as your Jira Automation webhook URL.

### Using curl

```bash
curl -X POST http://localhost:3000/webhooks/jira/in-progress \
  -H "Content-Type: application/json" \
  -H "x-jira-webhook-secret: your_shared_webhook_secret" \
  -d '{
    "issue": {
      "key": "ABC-123"
    }
  }'
```

The backend will fetch the full issue from Jira automatically.

### Full payload test

```bash
curl -X POST http://localhost:3000/webhooks/jira/in-progress \
  -H "Content-Type: application/json" \
  -H "x-jira-webhook-secret: your_shared_webhook_secret" \
  -d @docs/sample-webhook-payload.json
```

### Health check

```bash
curl http://localhost:3000/health
```

---

## API Reference

### `POST /webhooks/jira/in-progress`

**Headers:**
| Header | Required | Description |
|--------|----------|-------------|
| `Content-Type` | Yes | `application/json` |
| `x-jira-webhook-secret` | Yes | Shared secret matching `JIRA_WEBHOOK_SECRET` |

**Body:** Jira webhook payload (minimum: `{ "issue": { "key": "ABC-123" } }`)

**Responses:**
| Status | Meaning |
|--------|---------|
| `200` | Processed successfully (or intentionally ignored) |
| `400` | Missing issue key in payload |
| `401` | Invalid or missing webhook secret |
| `500` | Internal processing error |

---

## Idempotency

The backend prevents duplicate processing using two layers:

1. **In-memory cache**: Tracks `issueKey + date` pairs for the lifetime of the process
2. **Jira attachment check**: Before processing, checks if today's XLSX file already exists as an attachment

For production, replace the in-memory cache in `jiraWebhook.controller.js` with a database-backed store (Redis, PostgreSQL, etc.).

---

## Security

- Webhook secret validated on every request
- API tokens never logged
- Request body size limited to 1MB
- All external calls use retry with exponential backoff
- Constant-time comparison not needed here (secret is compared before any DB/API calls)

---

## Generated File Format

**Filename**: `{ISSUE-KEY}-generated-test-cases-{yyyy-mm-dd}.xlsx`

**Sheets**:
- `Test Cases` — all generated test cases with formatted columns
- `Assumptions` — LLM assumptions (if any)

**Columns**: Test Case ID, Title, Description, Preconditions, Test Steps, Test Data, Expected Result, Priority, Type, Status
