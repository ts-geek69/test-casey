export type TestCasePriority = 'High' | 'Medium' | 'Low';

export type TestCaseType =
    | 'Functional'
    | 'Negative'
    | 'Edge Case'
    | 'Regression'
    | 'UI'
    | 'API'
    | 'Performance';

export type TestCaseCategory =
    | 'Functional Behavior'
    | 'UI/UX Behavior'
    | 'Search Result Accuracy'
    | 'Map Navigation'
    | 'Marker Placement'
    | 'Tooltip Behavior'
    | 'Error Handling'
    | 'Performance'
    | 'Integration';

export interface TestCase {
    testCaseId: string;
    title: string;
    description: string;
    preconditions: string;
    testSteps: string;
    testData: string;
    expectedResult: string;
    priority: TestCasePriority;
    type: TestCaseType;
    status: string;
    category: TestCaseCategory | string;
}

export interface TestCaseGenerationResult {
    assumptions: string[];
    testCases: TestCase[];
}

export interface GeneratedFile {
    filePath: string;
    fileName: string;
}
