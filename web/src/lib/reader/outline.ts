import type { PDFDocumentProxy } from 'pdfjs-dist';
import { addSections, readContents, type Chapter } from './contents';
import { findPosition, readLinkTarget, type LinkTarget } from './link-target';

export interface OutlineEntry {
	/** Place in the tree, such as `2.0.1`. */
	id: string;
	title: string;
	target: LinkTarget | null;
	children: OutlineEntry[];
}

type PdfOutline = Awaited<ReturnType<PDFDocumentProxy['getOutline']>>;

export async function readOutline(pdf: PDFDocumentProxy): Promise<OutlineEntry[]> {
	// Null when the book has no outline, which the PDF.js types leave out.
	const pdfOutline = (await pdf.getOutline()) as PdfOutline | null;
	const outline = toEntries(pdfOutline ?? [], '');
	const isFlat = outline.every((entry) => entry.children.length === 0);
	if (outline.length === 0 || !isFlat) return outline;
	const [chapters, contents] = await Promise.all([
		Promise.all(outline.map((entry) => findChapterPage(pdf, entry))),
		readContents(pdf)
	]);
	return addSections(chapters, contents);
}

async function findChapterPage(
	pdf: PDFDocumentProxy,
	entry: OutlineEntry
): Promise<Chapter> {
	if (!entry.target || entry.target.kind === 'website') return { entry, page: null };
	const position = await findPosition(pdf, entry.target);
	return { entry, page: position?.page ?? null };
}

function toEntries(outline: PdfOutline, parentPath: string): OutlineEntry[] {
	return outline.map((item, index) => {
		const id = `${parentPath}${index}`;
		return {
			id,
			title: item.title,
			target: readLinkTarget(item),
			children: toEntries(item.items as PdfOutline, `${id}.`)
		};
	});
}
