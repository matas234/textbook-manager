import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { Highlight, PageBox, Position } from '../api';
import { findPageAt } from './find-page';
import { HighlightInput, type HighlightInputEvents } from './highlight-input';
import type { SearchMarks } from './match-marks';
import { boxesOf } from './page-box';
import { PageView, type FollowLink, type HighlightBox } from './page-view';
import type { PageSize } from './pdf';
import { chooseScale, stepScale, type Zoom, type ZoomStep } from './zoom';
import { enableTextSelection } from './text-selection';
import './book-view.css';

const PAGES_DRAWN_AHEAD = 2;
const MAX_JUMP_DELAY_MS = 500;

/** Page indexes, both included. */
interface PageRange {
	first: number;
	last: number;
}

/** In pixels from the top left corner of the scrolling window. */
export interface BoxPlace {
	left: number;
	top: number;
	bottom: number;
}

export interface BookViewEvents extends HighlightInputEvents {
	followLink: FollowLink;
	positionChanged: (position: Position) => void;
	scaleChanged: (scale: number) => void;
}

/** All pages of a book in a scrolling window. Only the pages near it are drawn. */
export class BookView {
	readonly #window: HTMLElement;
	readonly #pageSizes: PageSize[];
	readonly #events: BookViewEvents;
	readonly #pages: PageView[];
	readonly #resizeObserver = new ResizeObserver(() => this.#applyZoom());
	#zoom: Zoom = { kind: 'automatic' };
	#scale = 0;
	/** Pages being drawn for a jump that has not happened yet. */
	#jumpPages: PageRange | null = null;
	readonly #disableTextSelection: () => void;
	readonly #highlightInput: HighlightInput;

	constructor(
		scrollingWindow: HTMLElement,
		pdf: PDFDocumentProxy,
		pageSizes: PageSize[],
		start: Position,
		events: BookViewEvents
	) {
		this.#window = scrollingWindow;
		this.#pageSizes = pageSizes;
		this.#events = events;
		this.#pages = pageSizes.map(
			(size, index) => new PageView(pdf, index + 1, size, events.followLink)
		);
		const pageList = document.createElement('div');
		pageList.className = 'page-list';
		pageList.append(...this.#pages.map((page) => page.element));
		scrollingWindow.replaceChildren(pageList);
		this.#applyZoom();
		this.goTo(start);
		scrollingWindow.addEventListener('scroll', this.#update, { passive: true });
		this.#resizeObserver.observe(scrollingWindow);
		this.#highlightInput = new HighlightInput(scrollingWindow, events);
		this.#disableTextSelection = enableTextSelection(scrollingWindow);
	}

	showHighlights(highlights: Highlight[]): void {
		const boxesByPage = new Map<number, HighlightBox[]>();
		for (const highlight of highlights) {
			for (const box of boxesOf(highlight)) {
				const pageBoxes = boxesByPage.get(box.page) ?? [];
				const { color, shape } = highlight;
				pageBoxes.push({ kind: shape.kind, color, box });
				boxesByPage.set(box.page, pageBoxes);
			}
		}
		for (const [index, page] of this.#pages.entries()) {
			page.showHighlights(boxesByPage.get(index + 1) ?? []);
		}
	}

	showMatches(marks: SearchMarks): void {
		for (const page of this.#pages) page.showMatches(marks);
	}

	setSelectingArea(isSelectingArea: boolean): void {
		this.#highlightInput.isSelectingArea = isSelectingArea;
	}

	clearArea(): void {
		this.#highlightInput.clearArea();
	}

	findPlace(box: PageBox): BoxPlace {
		const page = this.#pages[box.page - 1].element.getBoundingClientRect();
		const window = this.#window.getBoundingClientRect();
		const top = page.top - window.top + box.top * page.height;
		return {
			left: page.left - window.left + box.left * page.width,
			top,
			bottom: top + box.height * page.height
		};
	}

	get position(): Position {
		const { scrollTop, scrollHeight, clientHeight } = this.#window;
		// A short last page never reaches the top of the window.
		const isAtEnd = scrollTop > 0 && scrollTop + clientHeight >= scrollHeight - 1;
		const lastIndex = this.#pages.length - 1;
		const index = isAtEnd ? lastIndex : this.#findPageAt(scrollTop);
		const { offsetTop, offsetHeight } = this.#pages[index].element;
		const pageFraction = (scrollTop - offsetTop) / offsetHeight;
		return { page: index + 1, pageFraction: Math.min(Math.max(pageFraction, 0), 1) };
	}

	goTo(position: Position): void {
		this.#window.scrollTop = this.#findScrollTop(position);
		this.#update();
	}

	/** Draws the pages before showing them, so no blank page flashes up. */
	async jumpTo(position: Position): Promise<void> {
		const jumpPages = this.#findVisiblePages(this.#findScrollTop(position));
		this.#jumpPages = jumpPages;
		const drawings = this.#pages
			.slice(jumpPages.first, jumpPages.last + 1)
			.map((page) => page.draw(this.#scale));
		await Promise.race([Promise.all(drawings), wait(MAX_JUMP_DELAY_MS)]);
		// The worker's drawing reaches the screen a frame after it is finished.
		await nextFrame();
		await nextFrame();
		if (this.#jumpPages !== jumpPages) return;
		this.#jumpPages = null;
		this.goTo(position);
	}

	#findScrollTop({ page, pageFraction }: Position): number {
		const index = Math.min(page, this.#pages.length) - 1;
		const { offsetTop, offsetHeight } = this.#pages[index].element;
		// Rounded up, because a browser may round down into the page before.
		return Math.ceil(offsetTop + pageFraction * offsetHeight);
	}

	stepZoom(step: ZoomStep): void {
		this.#zoom = { kind: 'fixed', scale: stepScale(this.#scale, step) };
		this.#applyZoom();
	}

	resetZoom(): void {
		this.#zoom = { kind: 'automatic' };
		this.#applyZoom();
	}

	destroy(): void {
		this.#jumpPages = null;
		this.#disableTextSelection();
		this.#highlightInput.destroy();
		this.#resizeObserver.disconnect();
		this.#window.removeEventListener('scroll', this.#update);
		for (const page of this.#pages) page.clear();
		this.#window.replaceChildren();
	}

	#applyZoom(): void {
		const scale = chooseScale(this.#zoom, this.#pageSizes, this.#window.clientWidth);
		if (scale === this.#scale) {
			this.#drawNearbyPages();
			return;
		}
		const position = this.position;
		this.#scale = scale;
		// Pages, text and links are sized by this, so they all resize at once.
		this.#window.style.setProperty('--total-scale-factor', String(scale));
		this.#centerHorizontally();
		this.goTo(position);
		this.#events.scaleChanged(scale);
	}

	#centerHorizontally(): void {
		const { scrollWidth, clientWidth } = this.#window;
		this.#window.scrollLeft = (scrollWidth - clientWidth) / 2;
	}

	readonly #update = (): void => {
		this.#drawNearbyPages();
		this.#events.positionChanged(this.position);
	};

	#drawNearbyPages(): void {
		const visible = this.#findVisiblePages(this.#window.scrollTop);
		const nearby = {
			first: visible.first - PAGES_DRAWN_AHEAD,
			last: visible.last + PAGES_DRAWN_AHEAD
		};
		// Visible pages first, so they appear first.
		for (const page of this.#pages.slice(visible.first, visible.last + 1)) {
			void page.draw(this.#scale);
		}
		for (const [index, page] of this.#pages.entries()) {
			if (isInRange(index, nearby)) void page.draw(this.#scale);
			else if (!isInRange(index, this.#jumpPages)) page.clear();
		}
	}

	#findVisiblePages(scrollTop: number): PageRange {
		return {
			first: this.#findPageAt(scrollTop),
			last: this.#findPageAt(scrollTop + this.#window.clientHeight)
		};
	}

	#findPageAt(y: number): number {
		const getTop = (index: number) => this.#pages[index].element.offsetTop;
		return findPageAt(y, this.#pages.length, getTop);
	}
}

function isInRange(index: number, range: PageRange | null): boolean {
	return range !== null && index >= range.first && index <= range.last;
}

function nextFrame(): Promise<number> {
	return new Promise((resolve) => requestAnimationFrame(resolve));
}

function wait(milliseconds: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
