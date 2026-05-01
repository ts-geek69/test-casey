import OpenAI from 'openai';
import { env } from '../config/env';
import { withRetry } from '../utils/retry';
import logger from '../utils/logger';
import type { TestCase, TestCaseGenerationResult } from '../types/testCase.types';

class TestCaseGenerationService {
    private readonly client: OpenAI;

    constructor() {
        this.client = new OpenAI({ apiKey: env.OPENAI_API_KEY });
    }

    /**
     * Generate QA test cases from a Jira ticket title and description.
     */
    async generateTestCases(
        title: string,
        description: string,
    ): Promise<TestCaseGenerationResult> {
        logger.info('OpenAI call started', { model: env.OPENAI_MODEL, title });

        const rawResponse = await withRetry(
            async () => {
                const completion = await this.client.chat.completions.create({
                    model: env.OPENAI_MODEL,
                    messages: [
                        { role: 'system', content: this.buildSystemPrompt() },
                        { role: 'user', content: this.buildUserPrompt(title, description) },
                    ],
                    temperature: 0.3,
                    response_format: { type: 'json_object' },
                });
                return completion.choices[0]?.message?.content ?? '';
            },
            { label: 'OpenAI generateTestCases' },
        );

        const result = this.parseResponse(rawResponse);

        logger.info('OpenAI call completed', {
            title,
            testCaseCount: result.testCases.length,
            assumptionCount: result.assumptions.length,
        });

        return result;
    }

    // ── Private helpers ───────────────────────────────────────────────────────────

    private buildSystemPrompt(): string {
        return `You are a Senior QA Engineer with deep expertise in web application testing, map-based features, search integrations, and UI/UX validation.

Your responsibilities:
- Generate comprehensive, production-quality test cases from Jira ticket details.
- Cover ALL of the following test categories where applicable:
    1. Functional behavior
    2. UI/UX behavior
    3. Search result accuracy
    4. Map navigation and marker placement
    5. Tooltip display behavior
    6. Error handling and edge cases
    7. Performance and integration scenarios
    8. Negative and boundary conditions
    9. Regression scenarios
    10. API-level validations

Context about the application under test:
- Web-based application using Mapbox for map rendering.
- Two search sources are integrated:
    (a) Mapbox built-in search — for general locations (cities, addresses, landmarks).
    (b) Custom database search — for store locations with latitude and longitude.
- Key behaviors to always validate:
    * When a user searches for a store name present in the database, ONLY store results from the database are shown (Mapbox results are suppressed).
    * When a user selects a Mapbox result, the map navigates to that location.
    * When a user selects a store result from the database, the map moves the pointer to the store's exact latitude and longitude.
    * Store markers appear on the map.
    * A tooltip displaying the store name appears on hover over a store marker.

Output rules:
- Return strict JSON only. No markdown, no explanation, no extra text.
- Test steps must be detailed enough for a manual QA engineer to execute without ambiguity.
- Test case IDs must be sequential: TC-001, TC-002, TC-003, etc.
- If the ticket description is unclear or incomplete, add assumptions in the assumptions array.
- Do not invent requirements not implied by the ticket, but DO apply the Mapbox/store context above to every ticket.`;
    }

    private buildUserPrompt(title: string, description: string): string {
        return `Act as a Senior QA Engineer and generate comprehensive test cases for the following Jira ticket.

═══════════════════════════════════════════════
TICKET TITLE:
${title}

TICKET DESCRIPTION:
${description || '(No description provided)'}
═══════════════════════════════════════════════

CONTEXT:
We have a battle map feature that integrates two search sources:
1. Mapbox built-in search (for general locations).
2. A custom database search (for store locations with latitude and longitude).

REQUIREMENTS TO COVER:
- When a user searches for a store name present in the database, only store results from the database are shown.
- When a user selects a Mapbox search result, the map navigates to that location.
- When a user selects a store result from the database, the map moves the pointer to the store's latitude and longitude.
- Store markers appear on the map.
- A tooltip displaying the store name appears on hover over a store marker.

TEST CATEGORIES TO INCLUDE (cover all that apply):
1. Functional behavior
2. UI/UX behavior
3. Search result accuracy
4. Map navigation and marker placement
5. Tooltip display behavior
6. Error handling and edge cases
7. Performance and integration scenarios

Return strict JSON only in this exact format:
{
  "assumptions": [
    "string assumption 1"
  ],
  "testCases": [
    {
      "testCaseId": "TC-001",
      "title": "Short descriptive title",
      "description": "What this test case validates",
      "preconditions": "What must be true before executing this test",
      "testSteps": "Step 1: ...\\nStep 2: ...\\nStep 3: ...",
      "testData": "Specific data values to use",
      "expectedResult": "Exact expected outcome",
      "priority": "High",
      "type": "Functional",
      "status": "Not Executed",
      "category": "Search Result Accuracy"
    }
  ]
}

RULES:
- Generate at minimum 15-20 test cases covering all categories above.
- Test case IDs must be sequential: TC-001, TC-002, TC-003, etc.
- "type" must be one of: Functional | Negative | Edge Case | Regression | UI | API | Performance
- "priority" must be one of: High | Medium | Low
- "category" must be one of: Functional Behavior | UI/UX Behavior | Search Result Accuracy | Map Navigation | Marker Placement | Tooltip Behavior | Error Handling | Performance | Integration
- Test steps must be numbered and clear enough for manual QA execution.
- Return JSON only. No markdown, no explanation.`;
    }

    private parseResponse(raw: string): TestCaseGenerationResult {
        let parsed: { assumptions?: unknown; testCases?: unknown };

        try {
            const cleaned = raw
                .replace(/^```(?:json)?\s*/i, '')
                .replace(/\s*```$/i, '')
                .trim();
            parsed = JSON.parse(cleaned) as typeof parsed;
        } catch (err) {
            logger.error('Failed to parse OpenAI response as JSON', {
                raw,
                error: (err as Error).message,
            });
            throw new Error('OpenAI returned invalid JSON');
        }

        const assumptions = Array.isArray(parsed.assumptions)
            ? (parsed.assumptions as string[])
            : [];

        const rawTestCases = Array.isArray(parsed.testCases)
            ? (parsed.testCases as Partial<TestCase>[])
            : [];

        if (rawTestCases.length === 0) {
            logger.warn('OpenAI returned zero test cases');
        }

        const testCases: TestCase[] = rawTestCases.map((tc, idx) => ({
            testCaseId: `TC-${String(idx + 1).padStart(3, '0')}`,
            title: tc.title ?? '',
            description: tc.description ?? '',
            preconditions: tc.preconditions ?? '',
            testSteps: tc.testSteps ?? '',
            testData: tc.testData ?? '',
            expectedResult: tc.expectedResult ?? '',
            priority: tc.priority ?? 'Medium',
            type: tc.type ?? 'Functional',
            status: tc.status ?? 'Not Executed',
            category: tc.category ?? '',
        }));

        return { assumptions, testCases };
    }
}

export default new TestCaseGenerationService();
