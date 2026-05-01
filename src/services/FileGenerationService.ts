import ExcelJS from 'exceljs';
import fs from 'fs';
import path from 'path';
import logger from '../utils/logger';
import type { TestCase, GeneratedFile } from '../types/testCase.types';

// Ensure temp directory exists at module load time
const TEMP_DIR = path.resolve(__dirname, '../../temp');
if (!fs.existsSync(TEMP_DIR)) {
    fs.mkdirSync(TEMP_DIR, { recursive: true });
}

interface ColumnDef {
    header: string;
    key: keyof TestCase | string;
    width: number;
}

const COLUMNS: ColumnDef[] = [
    { header: 'Test Case ID', key: 'testCaseId', width: 14 },
    { header: 'Category', key: 'category', width: 26 },
    { header: 'Title', key: 'title', width: 42 },
    { header: 'Description', key: 'description', width: 52 },
    { header: 'Preconditions', key: 'preconditions', width: 40 },
    { header: 'Test Steps', key: 'testSteps', width: 62 },
    { header: 'Test Data', key: 'testData', width: 32 },
    { header: 'Expected Result', key: 'expectedResult', width: 52 },
    { header: 'Priority', key: 'priority', width: 12 },
    { header: 'Type', key: 'type', width: 18 },
    { header: 'Status', key: 'status', width: 16 },
];

const CATEGORY_COLORS: Record<string, string> = {
    'Functional Behavior': 'FF1F4E79',
    'UI/UX Behavior': 'FF2E75B6',
    'Search Result Accuracy': 'FF375623',
    'Map Navigation': 'FF833C00',
    'Marker Placement': 'FF7030A0',
    'Tooltip Behavior': 'FF006B6B',
    'Error Handling': 'FFC00000',
    'Performance': 'FF7F7F7F',
    'Integration': 'FF4472C4',
};

const PRIORITY_COLORS: Record<string, { font: string; fill: string }> = {
    High: { font: 'FFCC0000', fill: 'FFFFD7D7' },
    Medium: { font: 'FF7D4E00', fill: 'FFFFF0CC' },
    Low: { font: 'FF1E6B1E', fill: 'FFD7F0D7' },
};

class FileGenerationService {
    /**
     * Generate a formatted XLSX file from test cases.
     * Produces: All Test Cases sheet + per-category sheets + Summary + Assumptions.
     */
    async generateXlsx(
        issueKey: string,
        testCases: TestCase[],
        assumptions: string[] = [],
    ): Promise<GeneratedFile> {
        const date = new Date().toISOString().slice(0, 10);
        const fileName = `${issueKey}-generated-test-cases-${date}.xlsx`;
        const filePath = path.join(TEMP_DIR, fileName);

        logger.info('Generating XLSX file', { issueKey, fileName, testCaseCount: testCases.length });

        const workbook = new ExcelJS.Workbook();
        workbook.creator = 'Jira OpenAI Test Case Generator';
        workbook.created = new Date();

        // Sheet 1: All test cases
        this.buildTestCaseSheet(workbook, 'All Test Cases', testCases);

        // Sheet 2+: One sheet per category
        const categories = [...new Set(testCases.map((tc) => tc.category).filter(Boolean))];
        for (const cat of categories) {
            const filtered = testCases.filter((tc) => tc.category === cat);
            const sheetName = sanitizeSheetName(cat);
            this.buildTestCaseSheet(workbook, sheetName, filtered, cat);
        }

        // Summary sheet
        this.buildSummarySheet(workbook, testCases, issueKey, date);

        // Assumptions sheet
        if (assumptions.length > 0) {
            this.buildAssumptionsSheet(workbook, assumptions);
        }

        await workbook.xlsx.writeFile(filePath);
        logger.info('XLSX file generated', { filePath, fileName });

        return { filePath, fileName };
    }

    /**
     * Generate a CSV file from test cases.
     */
    async generateCsv(issueKey: string, testCases: TestCase[]): Promise<GeneratedFile> {
        const date = new Date().toISOString().slice(0, 10);
        const fileName = `${issueKey}-generated-test-cases-${date}.csv`;
        const filePath = path.join(TEMP_DIR, fileName);

        logger.info('Generating CSV file', { issueKey, fileName });

        const headers = COLUMNS.map((c) => c.header);
        const rows = testCases.map((tc) => [
            tc.testCaseId,
            tc.category,
            tc.title,
            tc.description,
            tc.preconditions,
            tc.testSteps,
            tc.testData,
            tc.expectedResult,
            tc.priority,
            tc.type,
            tc.status,
        ]);

        const csvContent = [headers, ...rows]
            .map((row) => row.map(escapeCsvField).join(','))
            .join('\n');

        fs.writeFileSync(filePath, csvContent, 'utf8');
        logger.info('CSV file generated', { filePath, fileName });

        return { filePath, fileName };
    }

    /** Delete a temp file after it has been uploaded. */
    cleanup(filePath: string): void {
        try {
            if (fs.existsSync(filePath)) {
                fs.unlinkSync(filePath);
                logger.debug('Temp file cleaned up', { filePath });
            }
        } catch (err) {
            logger.warn('Failed to clean up temp file', {
                filePath,
                error: (err as Error).message,
            });
        }
    }

    // ── Private sheet builders ────────────────────────────────────────────────────

    private buildTestCaseSheet(
        workbook: ExcelJS.Workbook,
        sheetName: string,
        testCases: TestCase[],
        categoryFilter?: string,
    ): void {
        const sheet = workbook.addWorksheet(sheetName);
        sheet.columns = COLUMNS.map((c) => ({
            header: c.header,
            key: c.key as string,
            width: c.width,
        }));

        // Header row styling
        const headerRow = sheet.getRow(1);
        const headerColor = categoryFilter
            ? (CATEGORY_COLORS[categoryFilter] ?? 'FF1F4E79')
            : 'FF1F4E79';

        headerRow.font = { bold: true, size: 11, color: { argb: 'FFFFFFFF' } };
        headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: headerColor } };
        headerRow.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
        headerRow.height = 26;

        sheet.views = [{ state: 'frozen', ySplit: 1 }];

        // Data rows
        testCases.forEach((tc, idx) => {
            const row = sheet.addRow({
                testCaseId: tc.testCaseId,
                category: tc.category,
                title: tc.title,
                description: tc.description,
                preconditions: tc.preconditions,
                testSteps: tc.testSteps,
                testData: tc.testData,
                expectedResult: tc.expectedResult,
                priority: tc.priority,
                type: tc.type,
                status: tc.status,
            });

            row.eachCell((cell) => {
                cell.alignment = { wrapText: true, vertical: 'top' };
            });

            // Alternate row shading
            if (idx % 2 === 1) {
                row.eachCell((cell) => {
                    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE9EFF7' } };
                });
            }

            // Priority colour
            const pColors = PRIORITY_COLORS[tc.priority];
            if (pColors) {
                const priorityCell = row.getCell('priority');
                priorityCell.font = { bold: true, color: { argb: pColors.font } };
                priorityCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: pColors.fill } };
            }

            // Category colour
            const catColor = CATEGORY_COLORS[tc.category];
            if (catColor) {
                const catCell = row.getCell('category');
                catCell.font = { color: { argb: catColor } };
            }
        });

        // Borders
        const lastRowNum = sheet.lastRow?.number ?? 1;
        for (let r = 1; r <= lastRowNum; r++) {
            sheet.getRow(r).eachCell({ includeEmpty: true }, (cell) => {
                cell.border = {
                    top: { style: 'thin' },
                    left: { style: 'thin' },
                    bottom: { style: 'thin' },
                    right: { style: 'thin' },
                };
            });
        }
    }

    private buildSummarySheet(
        workbook: ExcelJS.Workbook,
        testCases: TestCase[],
        issueKey: string,
        date: string,
    ): void {
        const sheet = workbook.addWorksheet('Summary');

        sheet.mergeCells('A1:D1');
        const titleCell = sheet.getCell('A1');
        titleCell.value = `Test Case Summary — ${issueKey} (${date})`;
        titleCell.font = { bold: true, size: 14, color: { argb: 'FFFFFFFF' } };
        titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E79' } };
        titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
        sheet.getRow(1).height = 30;

        sheet.addRow([]);

        const totalsHeader = sheet.addRow(['Metric', 'Count']);
        totalsHeader.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        totalsHeader.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2E75B6' } };

        sheet.addRow(['Total Test Cases', testCases.length]);
        sheet.addRow(['High Priority', testCases.filter((t) => t.priority === 'High').length]);
        sheet.addRow(['Medium Priority', testCases.filter((t) => t.priority === 'Medium').length]);
        sheet.addRow(['Low Priority', testCases.filter((t) => t.priority === 'Low').length]);
        sheet.addRow([]);

        const catHeader = sheet.addRow(['Category', 'Count']);
        catHeader.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        catHeader.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF375623' } };

        const catCounts: Record<string, number> = {};
        testCases.forEach((tc) => {
            const cat = tc.category || 'Uncategorized';
            catCounts[cat] = (catCounts[cat] ?? 0) + 1;
        });
        Object.entries(catCounts).forEach(([cat, count]) => sheet.addRow([cat, count]));

        sheet.addRow([]);

        const typeHeader = sheet.addRow(['Type', 'Count']);
        typeHeader.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        typeHeader.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF7030A0' } };

        const typeCounts: Record<string, number> = {};
        testCases.forEach((tc) => {
            const t = tc.type || 'Unknown';
            typeCounts[t] = (typeCounts[t] ?? 0) + 1;
        });
        Object.entries(typeCounts).forEach(([type, count]) => sheet.addRow([type, count]));

        sheet.columns = [
            { key: 'col1', width: 36 },
            { key: 'col2', width: 12 },
        ];
    }

    private buildAssumptionsSheet(workbook: ExcelJS.Workbook, assumptions: string[]): void {
        const sheet = workbook.addWorksheet('Assumptions');
        sheet.columns = [
            { header: '#', key: 'num', width: 6 },
            { header: 'Assumption', key: 'assumption', width: 90 },
        ];

        const headerRow = sheet.getRow(1);
        headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E79' } };
        headerRow.alignment = { vertical: 'middle', horizontal: 'center' };
        headerRow.height = 22;

        assumptions.forEach((assumption, idx) => {
            const row = sheet.addRow({ num: idx + 1, assumption });
            row.getCell('assumption').alignment = { wrapText: true, vertical: 'top' };
            if (idx % 2 === 1) {
                row.eachCell((cell) => {
                    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE9EFF7' } };
                });
            }
        });

        sheet.views = [{ state: 'frozen', ySplit: 1 }];
    }
}

function escapeCsvField(value: string): string {
    const str = String(value ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
        return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
}

/**
 * Sanitize a string for use as an Excel worksheet name.
 * Excel forbids: * ? : \ / [ ]  and names longer than 31 characters.
 */
function sanitizeSheetName(name: string): string {
    return name
        .replace(/[*?:\\/\[\]]/g, '-') // replace forbidden chars with dash
        .replace(/\s+/g, ' ')          // collapse multiple spaces
        .trim()
        .substring(0, 31);             // Excel max sheet name length
}

export default new FileGenerationService();
