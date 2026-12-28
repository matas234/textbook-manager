import type { PDFPageProxy } from 'pdfjs-dist';

/** A piece of text with PDF coordinates, where y grows upwards. */
export interface TextRun {
	text: string;
	x: number;
	y: number;
	width: number;
	height: number;
}

export interface TextLine {
	text: string;
	top: number;
	height: number;
}

/** In text heights. Subscripts sit less than this below their line. */
const MAX_BASELINE_SHIFT = 0.6;
const MIN_SPACE_WIDTH = 0.15;

export async function readTextLines(page: PDFPageProxy): Promise<TextLine[]> {
	const { items } = await page.getTextContent();
	const runs = items.flatMap((item): TextRun[] => {
		if (!('str' in item) || item.str.trim() === '') return [];
		const [, , , , x, y] = item.transform as number[];
		return [{ text: item.str, x, y, width: item.width, height: item.height }];
	});
	return joinIntoLines(runs);
}

export function joinIntoLines(runs: TextRun[]): TextLine[] {
	const lines: TextRun[][] = [];
	for (const run of runs) {
		const line = lines.find(
			([first]) => Math.abs(first.y - run.y) < first.height * MAX_BASELINE_SHIFT
		);
		if (line) line.push(run);
		else lines.push([run]);
	}
	return lines.map((line) => ({
		text: joinRuns(line.toSorted((a, b) => a.x - b.x)),
		top: line[0].y + line[0].height,
		height: line[0].height
	}));
}

function joinRuns(runs: TextRun[]): string {
	let text = '';
	let end = -Infinity;
	for (const run of runs) {
		const hasSpace = run.x - end > run.height * MIN_SPACE_WIDTH;
		text += hasSpace ? ` ${run.text}` : run.text;
		end = run.x + run.width;
	}
	return attachAccents(text).replace(/\s+/g, ' ').trim();
}

/** Some PDFs draw é as an accent followed by a plain e. */
function attachAccents(text: string): string {
	return text.replace(/´\s*(\p{L})/gu, '$1\u0301').normalize('NFC');
}

/** Letters and digits only, for comparing titles set in different ways. */
export function simplify(text: string): string {
	return text
		.normalize('NFKD')
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]/gu, '');
}
