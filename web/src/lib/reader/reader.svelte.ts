import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
	bookFileUrl,
	savePosition,
	type Book,
	type Highlight,
	type PageBox,
	type Position,
	type SectionList,
	type Shape
} from '../api';
import { BookSearch, type Match } from './book-search.svelte';
import { BookView, type BoxPlace } from './book-view';
import { DelayedSaver, type SaveOutcome } from './delayed-saver';
import type { PagePoint } from './highlight-input';
import { Highlights } from './highlights.svelte';
import { findPosition, type PlaceInBook } from './link-target';
import { readOutline } from './outline';
import { boxesOf, findHighlightAt } from './page-box';
import { readPageSizes, startOpening } from './pdf';
import { toSectionDrafts } from './section-drafts';
import { findSectionPath } from './section-tree';
import { Sections } from './sections.svelte';
import { toPercent, type ZoomStep } from './zoom';

const BOOK_START: Position = { page: 1, pageFraction: 0 };

type Status =
	| { kind: 'opening'; percent: number }
	| { kind: 'open'; pageCount: number; search: BookSearch }
	| { kind: 'failed' };

/** What the highlight popup is about. */
export type Picked =
	{ kind: 'new'; shape: Shape } | { kind: 'saved'; highlightId: number };

interface Popup {
	picked: Picked;
	/** The popup is shown next to this. */
	anchor: PageBox;
	place: BoxPlace;
}

/** The open book and everything shown about it. */
export class Reader {
	status = $state.raw<Status>({ kind: 'opening', percent: 0 });
	/** False while a new book's outline is being read. */
	sectionsAreReady = $state(false);
	popup = $state.raw<Popup | null>(null);
	isSelectingArea = $state(false);
	/** True after a change that did not reach the server. */
	savingFailed = $state(false);
	currentPage = $state(1);
	zoomPercent = $state(100);
	/** Places jumped away from, the latest last. */
	#jumpedFrom = $state.raw<Position[]>([]);
	readonly canJumpBack = $derived(this.#jumpedFrom.length > 0);

	readonly #book: Book;
	readonly sections: Sections;
	/** The section being read and everything it is part of, outermost first. */
	readonly openSections = $derived.by(() =>
		findSectionPath(this.sections.all, this.currentPage)
	);
	readonly highlights: Highlights;
	readonly #positionSaver: DelayedSaver<Position>;
	#lastSave: Promise<unknown> = Promise.resolve();
	#pdf: PDFDocumentProxy | null = null;
	#view: BookView | null = null;

	constructor(book: Book, sectionList: SectionList, highlights: Highlight[]) {
		this.#book = book;
		this.sections = new Sections(book.id, sectionList);
		this.sectionsAreReady = sectionList.sections.length > 0;
		this.highlights = new Highlights(book.id, highlights, (all) =>
			this.#view?.showHighlights(all)
		);
		this.#positionSaver = new DelayedSaver((position) =>
			trySaving(() => savePosition(book.id, position))
		);
	}

	/** Runs changes one after another, so a late answer never hides a newer change. */
	save(change: () => Promise<void>): Promise<SaveOutcome> {
		const saving = this.#lastSave.then(() => trySaving(change));
		this.#lastSave = saving;
		return saving.then((outcome) => {
			this.savingFailed = outcome === 'failed';
			return outcome;
		});
	}

	/** Attachment that shows the book in `scrollingWindow`. */
	readonly show = (scrollingWindow: HTMLElement): (() => void) => {
		const opening = startOpening(bookFileUrl(this.#book.id));
		const closed = new AbortController();
		opening.onProgress = ({ percent }: { percent: number }) => {
			if (this.status.kind !== 'opening' || Number.isNaN(percent)) return;
			this.status = { kind: 'opening', percent };
		};
		opening.promise
			.then((pdf) => this.#showPages(pdf, scrollingWindow, closed.signal))
			.catch((error: unknown) => {
				if (closed.signal.aborted) return;
				console.error('Opening the book failed', error);
				this.status = { kind: 'failed' };
			});
		return () => {
			closed.abort();
			this.savePositionNow();
			if (this.status.kind === 'open') this.status.search.stop();
			this.#view?.destroy();
			void opening.destroy();
		};
	};

	async #showPages(
		pdf: PDFDocumentProxy,
		scrollingWindow: HTMLElement,
		closed: AbortSignal
	): Promise<void> {
		const pageSizes = await readPageSizes(pdf);
		closed.throwIfAborted();
		this.#pdf = pdf;
		const start = this.#book.position ?? BOOK_START;
		this.#view = new BookView(scrollingWindow, pdf, pageSizes, start, {
			followLink: (place) => void this.#jumpToPlace(place),
			positionChanged: this.#positionChanged,
			scaleChanged: (scale) => (this.zoomPercent = toPercent(scale)),
			clicked: this.#pickAt,
			selected: this.#pickNew
		});
		this.#view.showHighlights(this.highlights.all);
		const search = new BookSearch(pdf, (marks) => this.#view?.showMatches(marks));
		this.status = { kind: 'open', pageCount: pdf.numPages, search };
		scrollingWindow.focus();
		if (!this.sectionsAreReady) await this.#saveOutline(pdf, closed);
	}

	async #saveOutline(pdf: PDFDocumentProxy, closed: AbortSignal): Promise<void> {
		try {
			const sections = await toSectionDrafts(pdf, await readOutline(pdf));
			closed.throwIfAborted();
			const outline = { pageCount: pdf.numPages, sections };
			if (sections.length > 0) {
				await this.save(() => this.sections.saveFirstOutline(outline));
			}
		} catch (error) {
			if (closed.aborted) return;
			console.error('Reading the outline failed', error);
		}
		this.sectionsAreReady = true;
	}

	readonly #positionChanged = (position: Position): void => {
		this.currentPage = position.page;
		this.#positionSaver.schedule(position);
		this.#movePopup();
	};

	readonly savePositionNow = (): void => void this.#positionSaver.saveNow();

	readonly #pickAt = (point: PagePoint | null): void => {
		const highlight =
			point && findHighlightAt(this.highlights.all, point.page, point.x, point.y);
		if (!highlight) {
			this.closePopup();
			return;
		}
		const picked: Picked = { kind: 'saved', highlightId: highlight.id };
		this.#openPopup(picked, boxesOf(highlight).at(-1)!);
	};

	readonly #pickNew = (shape: Shape): void => {
		this.setSelectingArea(false);
		const anchor = shape.kind === 'text' ? shape.boxes.at(-1)! : shape.box;
		this.#openPopup({ kind: 'new', shape }, anchor);
	};

	#openPopup(picked: Picked, anchor: PageBox): void {
		if (!this.#view) return;
		this.popup = { picked, anchor, place: this.#view.findPlace(anchor) };
	}

	#movePopup(): void {
		if (!this.popup) return;
		this.#openPopup(this.popup.picked, this.popup.anchor);
	}

	closePopup(): void {
		if (this.popup?.picked.kind === 'new') document.getSelection()?.empty();
		this.popup = null;
		this.#view?.clearArea();
	}

	setSelectingArea(isSelectingArea: boolean): void {
		this.isSelectingArea = isSelectingArea;
		this.#view?.setSelectingArea(isSelectingArea);
	}

	startSelectingArea(): void {
		this.closePopup();
		this.setSelectingArea(true);
	}

	stepZoom(step: ZoomStep): void {
		this.#view?.stepZoom(step);
	}

	resetZoom(): void {
		this.#view?.resetZoom();
	}

	async #jumpToPlace(place: PlaceInBook): Promise<void> {
		if (!this.#pdf) return;
		try {
			const position = await findPosition(this.#pdf, place);
			if (position) this.jumpTo(position);
		} catch (error) {
			console.error('Following a link failed', error);
		}
	}

	async jumpToMatch(search: BookSearch, match: Match): Promise<void> {
		search.select(match);
		try {
			this.jumpTo(await search.findPosition(match));
		} catch (error) {
			console.error('Jumping to a match failed', error);
		}
	}

	jumpToPage(page: number): void {
		this.jumpTo({ page, pageFraction: 0 });
	}

	jumpTo(position: Position): void {
		if (!this.#view) return;
		this.#jumpedFrom = [...this.#jumpedFrom, this.#view.position];
		void this.#view.jumpTo(position);
	}

	jumpBack(): void {
		const position = this.#jumpedFrom.at(-1);
		if (!position) return;
		this.#jumpedFrom = this.#jumpedFrom.slice(0, -1);
		void this.#view?.jumpTo(position);
	}
}

async function trySaving(change: () => Promise<void>): Promise<SaveOutcome> {
	try {
		await change();
		return 'saved';
	} catch (error) {
		console.error('Saving failed', error);
		return 'failed';
	}
}
