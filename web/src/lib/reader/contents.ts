import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { OutlineEntry } from './outline';
import { readTextLines, simplify } from './text-lines';

/** A line of the printed table of contents. */
export interface ContentsEntry {
	/** Such as `2.1` or `Appendix A`. */
	number: string | null;
	title: string;
	printedPage: number;
}

export interface Chapter {
	entry: OutlineEntry;
	/** Counted from 1, null when the outline does not say. */
	page: number | null;
}

const LAST_PAGE_TO_SEARCH = 40;
const NUMBER = String.raw`\d+(?:\.\d+)*|[A-Z](?:\.\d+)+|(?:Appendix|Chapter|Part) [A-Z\d]+`;
const NUMBERED_LINE = new RegExp(`^(?:${NUMBER}) `);
const ENTRY_LINE = new RegExp(
	String.raw`^(?:(?<number>${NUMBER}) )?(?<title>.*?\p{L}.*?)[\s.]* (?<page>\d+)$`,
	'u'
);

export async function readContents(pdf: PDFDocumentProxy): Promise<ContentsEntry[]> {
	const entries: ContentsEntry[] = [];
	let isInContents = false;
	const lastPage = Math.min(pdf.numPages, LAST_PAGE_TO_SEARCH);
	for (let pageNumber = 1; pageNumber <= lastPage; pageNumber++) {
		const lines = await readTextLines(await pdf.getPage(pageNumber));
		const texts = lines.map((line) => line.text);
		isInContents ||= texts.some(isContentsHeading);
		if (!isInContents) continue;
		const pageEntries = parseContents(texts);
		if (pageEntries.length === 0) break;
		entries.push(...pageEntries);
	}
	return entries;
}

function isContentsHeading(text: string): boolean {
	return ['contents', 'tableofcontents'].includes(simplify(text));
}

export function parseContents(lines: string[]): ContentsEntry[] {
	const entries: ContentsEntry[] = [];
	let unfinishedLine = '';
	for (const line of lines) {
		const text = unfinishedLine + line;
		unfinishedLine = '';
		const { number, title, page } = ENTRY_LINE.exec(text)?.groups ?? {};
		if (page && !isContentsHeading(title)) {
			entries.push({ number: number ?? null, title, printedPage: Number(page) });
		} else if (NUMBERED_LINE.test(text) && !simplify(text).endsWith('contents')) {
			unfinishedLine = `${text} `;
		}
	}
	return entries;
}

/** Puts the sections listed in the contents under the chapters of a flat outline. */
export function addSections(
	chapters: Chapter[],
	contents: ContentsEntry[]
): OutlineEntry[] {
	const pagesBefore = countPagesBeforePageOne(chapters, contents);
	const outline = chapters.map(({ entry }) => ({
		...entry,
		children: [...entry.children]
	}));
	if (pagesBefore === null) return outline;

	/** Entries that a following, deeper section belongs to, outermost first. */
	let parents: OutlineEntry[] = [];
	for (const { number, title, printedPage } of contents) {
		const page = printedPage + pagesBefore;
		const fullTitle = number ? `${number} ${title}` : title;
		const depth = number?.includes('.') ? number.split('.').length - 1 : 0;
		const chapterIndex = chapters.findIndex((chapter) => chapter.page === page);
		if (depth === 0 && chapterIndex >= 0) {
			const chapter = outline[chapterIndex];
			// The contents have titles that the outline cut off at a formula.
			if (number) chapter.title = fullTitle;
			parents = [chapter];
			continue;
		}
		parents = parents.slice(0, Math.max(depth, 1));
		const parent = parents.at(-1);
		if (!parent) continue;
		const section: OutlineEntry = {
			id: `${parent.id}.${parent.children.length}`,
			title: fullTitle,
			target: { kind: 'heading', page, text: fullTitle },
			children: []
		};
		parent.children.push(section);
		parents.push(section);
	}
	return outline;
}

/** Compares chapters found in both lists. Null when they have none in common. */
function countPagesBeforePageOne(
	chapters: Chapter[],
	contents: ContentsEntry[]
): number | null {
	const votes = new Map<number, number>();
	for (const { entry, page } of chapters) {
		const title = simplify(entry.title);
		const match = contents.find((candidate) => simplify(candidate.title) === title);
		if (!match || page === null) continue;
		const difference = page - match.printedPage;
		votes.set(difference, (votes.get(difference) ?? 0) + 1);
	}
	const [winner] = [...votes].sort(([, a], [, b]) => b - a);
	return winner ? winner[0] : null;
}
