import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { Position, SectionDraft } from '../api';
import { findPosition } from './link-target';
import type { OutlineEntry } from './outline';

interface FlatEntry {
	title: string;
	depth: number;
	/** Null when the outline does not say. */
	position: Position | null;
}

const BOOK_START: Position = { page: 1, pageFraction: 0 };

/** Turns the outline of a PDF into sections that can be saved. */
export async function toSectionDrafts(
	pdf: PDFDocumentProxy,
	outline: OutlineEntry[]
): Promise<SectionDraft[]> {
	const entries: FlatEntry[] = [];
	// One at a time, so the pages on screen are not kept waiting.
	for (const { entry, depth } of flatten(outline, 0)) {
		const { title, target } = entry;
		const isInBook = target !== null && target.kind !== 'website';
		const position = isInBook ? await findPosition(pdf, target) : null;
		entries.push({ title: title.trim() || 'Untitled', depth, position });
	}
	return fillPositions(entries);
}

function flatten(
	entries: OutlineEntry[],
	depth: number
): { entry: OutlineEntry; depth: number }[] {
	return entries.flatMap((entry) => [
		{ entry, depth },
		...flatten(entry.children, depth + 1)
	]);
}

/** An entry without a place starts where the next one does, or else the last one. */
export function fillPositions(entries: FlatEntry[]): SectionDraft[] {
	const last = entries.findLast(({ position }) => position)?.position ?? BOOK_START;
	return entries.map(({ title, depth, position }, index) => {
		const next = entries.slice(index).find((entry) => entry.position)?.position;
		return { id: null, title, depth, ...(position ?? next ?? last) };
	});
}
