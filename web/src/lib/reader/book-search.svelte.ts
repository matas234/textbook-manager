import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { Position } from '../api';
import { toPosition } from './link-target';
import type { MatchPlace, SearchMarks } from './match-marks';
import {
	findMatches,
	foldQuery,
	joinPieces,
	readContext,
	type PageText
} from './page-text';
import { listTextItems, toPieces } from './text-items';

/** One letter would match nearly everywhere. */
const MIN_QUERY_LENGTH = 2;
const MAX_MATCHES = 500;

export interface Match extends MatchPlace {
	key: string;
	before: string;
	text: string;
	after: string;
}

type SearchStatus = 'idle' | 'searching' | 'finished' | 'too-many-matches' | 'failed';
type SearchableText = Pick<PageText, 'display' | 'folded'>;

/** Searches the text of an open book, page by page. */
export class BookSearch {
	query = $state('');
	/** In reading order. */
	matches = $state.raw<Match[]>([]);
	status = $state<SearchStatus>('idle');
	selected = $state.raw<Match | null>(null);
	readonly #pdf: PDFDocumentProxy;
	readonly #showMarks: (marks: SearchMarks) => void;
	/** Entry N is the text of page N, once it has been read. */
	readonly #textByPage: (SearchableText | undefined)[] = [];
	#foldedQuery = '';
	#running = new AbortController();

	constructor(pdf: PDFDocumentProxy, showMarks: (marks: SearchMarks) => void) {
		this.#pdf = pdf;
		this.#showMarks = showMarks;
	}

	search(query: string): void {
		this.stop();
		this.query = query;
		this.matches = [];
		const folded = foldQuery(query);
		this.#foldedQuery = folded.length < MIN_QUERY_LENGTH ? '' : folded;
		this.select(null);
		if (this.#foldedQuery === '') {
			this.status = 'idle';
			return;
		}
		this.status = 'searching';
		const { signal } = this.#running;
		this.#searchPages(this.#foldedQuery, signal).catch((error: unknown) => {
			if (signal.aborted) return;
			console.error('Searching failed', error);
			this.status = 'failed';
		});
	}

	stop(): void {
		this.#running.abort();
		this.#running = new AbortController();
	}

	select(match: Match | null): void {
		this.selected = match;
		this.#showMarks({ foldedQuery: this.#foldedQuery, selected: match });
	}

	async #searchPages(foldedQuery: string, signal: AbortSignal): Promise<void> {
		// One at a time, so the pages on screen are not kept waiting.
		for (let page = 1; page <= this.#pdf.numPages; page++) {
			const text = this.#textByPage[page] ?? (await this.#readText(page));
			signal.throwIfAborted();
			const found = listMatches(page, text, foldedQuery);
			if (found.length === 0) continue;
			this.matches = [...this.matches, ...found].slice(0, MAX_MATCHES);
			if (this.matches.length < MAX_MATCHES) continue;
			this.status = 'too-many-matches';
			return;
		}
		this.status = 'finished';
	}

	async #readText(pageNumber: number): Promise<SearchableText> {
		const page = await this.#pdf.getPage(pageNumber);
		const items = listTextItems(await page.getTextContent());
		const { display, folded } = joinPieces(toPieces(items));
		const text = { display, folded };
		this.#textByPage[pageNumber] = text;
		return text;
	}

	async findPosition({ page, indexOnPage }: Match): Promise<Position> {
		const pdfPage = await this.#pdf.getPage(page);
		const items = listTextItems(await pdfPage.getTextContent());
		const { folded, origins } = joinPieces(toPieces(items));
		const start = findMatches(folded, this.#foldedQuery).at(indexOnPage);
		if (start === undefined) return toPosition(pdfPage, null);
		const { transform, height } = items[origins[start].piece];
		const [, , , , , bottom] = transform as number[];
		return toPosition(pdfPage, bottom + height);
	}
}

function listMatches(
	page: number,
	{ display, folded }: SearchableText,
	foldedQuery: string
): Match[] {
	return findMatches(folded, foldedQuery).map((start, indexOnPage) => {
		const end = start + foldedQuery.length;
		return {
			key: `${page}-${indexOnPage}`,
			page,
			indexOnPage,
			text: display.slice(start, end),
			...readContext(display, start, end)
		};
	});
}
