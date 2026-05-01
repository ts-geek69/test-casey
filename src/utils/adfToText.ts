/** Minimal ADF node shape — we only care about the fields we use */
interface AdfNode {
    type?: string;
    text?: string;
    content?: AdfNode[];
    marks?: AdfMark[];
    attrs?: Record<string, unknown>;
}

interface AdfMark {
    type: string;
}

/**
 * Converts Atlassian Document Format (ADF) JSON to plain text.
 * Handles the most common node types used in Jira descriptions.
 */
export function adfToText(adf: AdfNode | string | null | undefined): string {
    if (!adf) return '';
    if (typeof adf === 'string') return adf;
    if (typeof adf !== 'object') return String(adf);
    return extractText(adf).trim();
}

function extractText(node: AdfNode): string {
    if (!node || typeof node !== 'object') return '';

    switch (node.type) {
        case 'doc':
            return processChildren(node) + '\n';

        case 'paragraph':
            return processChildren(node) + '\n';

        case 'text':
            return node.text ?? '';

        case 'hardBreak':
            return '\n';

        case 'heading': {
            const level = (node.attrs?.level as number | undefined) ?? 1;
            return '#'.repeat(level) + ' ' + processChildren(node) + '\n';
        }

        case 'bulletList':
            return processListItems(node, '• ') + '\n';

        case 'orderedList': {
            let index = (node.attrs?.order as number | undefined) ?? 1;
            return (
                (node.content ?? [])
                    .map((item) => {
                        const text = `${index}. ${processChildren(item)}`;
                        index++;
                        return text;
                    })
                    .join('\n') + '\n'
            );
        }

        case 'listItem':
            return processChildren(node);

        case 'blockquote':
            return (
                processChildren(node)
                    .split('\n')
                    .map((line) => `> ${line}`)
                    .join('\n') + '\n'
            );

        case 'codeBlock': {
            const lang = node.attrs?.language ? `(${node.attrs.language as string})` : '';
            return `[Code ${lang}]\n${processChildren(node)}\n[/Code]\n`;
        }

        case 'inlineCard':
        case 'blockCard':
            return (node.attrs?.url as string | undefined) ?? '';

        case 'mention':
            return `@${(node.attrs?.text as string | undefined) ?? (node.attrs?.id as string | undefined) ?? 'mention'}`;

        case 'emoji':
            return (node.attrs?.text as string | undefined) ?? (node.attrs?.shortName as string | undefined) ?? '';

        case 'table':
            return processTable(node) + '\n';

        case 'tableRow':
            return processChildren(node);

        case 'tableCell':
        case 'tableHeader':
            return processChildren(node) + '\t';

        case 'rule':
            return '---\n';

        case 'panel': {
            const panelType = ((node.attrs?.panelType as string | undefined) ?? 'PANEL').toUpperCase();
            return `[${panelType}]\n${processChildren(node)}[/${panelType}]\n`;
        }

        case 'expand':
            return `[${(node.attrs?.title as string | undefined) ?? 'Expand'}]\n${processChildren(node)}\n`;

        case 'mediaGroup':
        case 'mediaSingle':
            return '[Attachment]\n';

        case 'media':
            return node.attrs?.alt ? `[Image: ${node.attrs.alt as string}]` : '[Image]';

        default:
            return processChildren(node);
    }
}

function processChildren(node: AdfNode): string {
    if (!node.content || !Array.isArray(node.content)) return '';
    return node.content.map(extractText).join('');
}

function processListItems(node: AdfNode, bullet: string): string {
    return (node.content ?? [])
        .map((item) => `${bullet}${processChildren(item)}`)
        .join('\n');
}

function processTable(node: AdfNode): string {
    return (node.content ?? [])
        .map((row) => {
            const cells = (row.content ?? [])
                .map((cell) => processChildren(cell).trim())
                .join(' | ');
            return `| ${cells} |`;
        })
        .join('\n');
}
