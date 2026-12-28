import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import type { Position } from '../api';
import { readTextLines, simplify, type TextLine } from './text-lines';

/** Part of a page kept above a jump target, which often sits below its heading. */
const SPACE_ABOVE_TARGET = 0.08;

/** A named destination, or an explicit one: page, fit mode, coordinates. */
export type Destination = string | unknown[];

export type LinkTarget = { kind: 'website'; url: string } | PlaceInBook;

export type PlaceInBook =
	| { kind: 'destination'; destination: Destination }
	/** A heading printed on a page counted from 1. */
	| { kind: 'heading'; page: number; text: string };

/** The link fields of a PDF.js outline item or annotation. */
export interface PdfLink {
	url?: string | null;
	dest?: Destination | null;
}

export function readLinkTarget({ url, dest }: PdfLink): LinkTarget | null {
	if (url) return { kind: 'website', url };
	if (dest) return { kind: 'destination', destination: dest };
	return null;
}

export function findPosition(
	pdf: PDFDocumentProxy,
	place: PlaceInBook
): Promise<Position | null> {
	switch (place.kind) {
		case 'destination':
			return findDestination(pdf, place.destination);
		case 'heading':
			return findHeadingPosition(pdf, place.page, place.text);
	}
}

async function findHeadingPosition(
	pdf: PDFDocumentProxy,
	pageNumber: number,
	heading: string
): Promise<Position | null> {
	if (pageNumber < 1 || pageNumber > pdf.numPages) return null;
	const page = await pdf.getPage(pageNumber);
	const line = findHeading(await readTextLines(page), heading);
	return toPosition(page, line?.top ?? null);
}

/** Skips the page header, which may repeat the heading in smaller letters. */
export function findHeading(lines: TextLine[], heading: string): TextLine | null {
	const wanted = simplify(heading);
	const matches = lines.filter((line) => {
		const text = simplify(line.text);
		// A long heading continues on the next line.
		const isItsStart = text.length > wanted.length / 2 && wanted.startsWith(text);
		return isItsStart || text.startsWith(wanted);
	});
	const [tallest] = matches.toSorted((a, b) => b.height - a.height);
	return tallest ?? null;
}

async function findDestination(
	pdf: PDFDocumentProxy,
	destination: Destination
): Promise<Position | null> {
	const explicit =
		typeof destination === 'string'
			? ((await pdf.getDestination(destination)) as unknown[] | null)
			: destination;
	if (!explicit) return null;
	const pageIndex = await findPageIndex(pdf, explicit[0]);
	if (pageIndex < 0 || pageIndex >= pdf.numPages) return null;
	const page = await pdf.getPage(pageIndex + 1);
	return toPosition(page, readTop(explicit));
}

/** `top` is a PDF coordinate, which grows upwards. */
export function toPosition(page: PDFPageProxy, top: number | null): Position {
	if (top === null) return { page: page.pageNumber, pageFraction: 0 };
	const viewport = page.getViewport({ scale: 1 });
	const [, y] = viewport.convertToViewportPoint(0, top) as [number, number];
	const pageFraction = Math.min(
		Math.max(y / viewport.height - SPACE_ABOVE_TARGET, 0),
		1
	);
	return { page: page.pageNumber, pageFraction };
}

function findPageIndex(pdf: PDFDocumentProxy, page: unknown): Promise<number> {
	if (typeof page === 'number') return Promise.resolve(page);
	return pdf.getPageIndex(page as Parameters<PDFDocumentProxy['getPageIndex']>[0]);
}

/** Reads the top coordinate, whose place depends on the destination's fit mode. */
export function readTop([, mode, ...coordinates]: unknown[]): number | null {
	const top = coordinates[topIndex((mode as { name: string }).name)];
	return typeof top === 'number' ? top : null;
}

function topIndex(modeName: string): number {
	switch (modeName) {
		case 'XYZ':
			return 1;
		case 'FitH':
		case 'FitBH':
			return 0;
		case 'FitR':
			return 3;
		default:
			return -1;
	}
}
