import { findMatches, joinPieces, type PageText, type TextPiece } from './page-text';

export interface MatchPlace {
	page: number;
	/** Counts the matches on the page from 0. */
	indexOnPage: number;
}

/** What to mark in the book while searching. */
export interface SearchMarks {
	foldedQuery: string;
	selected: MatchPlace | null;
}

/** The text of a drawn page. `elements` has one entry per piece. */
export interface DrawnText {
	pieces: TextPiece[];
	elements: HTMLElement[];
}

const matchHighlight = new Highlight();
const selectedHighlight = new Highlight();
selectedHighlight.priority = 1;
CSS.highlights.set('search-match', matchHighlight);
CSS.highlights.set('selected-match', selectedHighlight);

/** Marks the matches on a drawn page. Returns a function that removes the marks. */
export function markMatches(
	drawnText: DrawnText,
	foldedQuery: string,
	selectedIndex: number | null
): () => void {
	const text = joinPieces(drawnText.pieces);
	const ranges = findMatches(text.folded, foldedQuery).map((start) =>
		createRange(drawnText.elements, text, start, start + foldedQuery.length)
	);
	for (const range of ranges) matchHighlight.add(range);
	const selected = selectedIndex === null ? undefined : ranges[selectedIndex];
	if (selected) selectedHighlight.add(selected);
	return () => {
		for (const range of ranges) {
			matchHighlight.delete(range);
			selectedHighlight.delete(range);
		}
	};
}

function createRange(
	elements: HTMLElement[],
	{ origins }: PageText,
	start: number,
	end: number
): Range {
	const first = origins[start];
	const last = origins[end - 1];
	const range = document.createRange();
	range.setStart(elements[first.piece].firstChild!, first.start);
	range.setEnd(elements[last.piece].firstChild!, last.end);
	return range;
}
