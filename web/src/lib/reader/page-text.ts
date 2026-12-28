/** A piece of text as the PDF draws it, often part of a line. */
export interface TextPiece {
	text: string;
	endsLine: boolean;
}

/** Where a character of `PageText` comes from. */
interface Origin {
	piece: number;
	start: number;
	end: number;
}

/** The three lists have the same length, so an index fits all of them. */
export interface PageText {
	display: string;
	/** Without case and accents and with plain dashes and quotes, for searching. */
	folded: string;
	origins: Origin[];
}

const CONTEXT_LENGTH = 50;

export function joinPieces(pieces: TextPiece[]): PageText {
	let display = '';
	let folded = '';
	const origins: Origin[] = [];

	const add = (character: string, origin: Origin) => {
		const isRepeatedSpace = character === ' ' && /^$| $/.test(display);
		if (isRepeatedSpace) return;
		display += character;
		folded += fold(character);
		origins.push(origin);
	};
	const removeLast = () => {
		display = display.slice(0, -1);
		folded = folded.slice(0, -1);
		origins.pop();
	};

	for (const [piece, { text, endsLine }] of pieces.entries()) {
		let start = 0;
		for (const character of text) {
			const end = start + character.length;
			for (const plain of toPlainCharacters(character)) {
				add(plain, { piece, start, end });
			}
			start = end;
		}
		if (!endsLine) continue;
		// A word split at the end of a line is found as one word.
		if (/\p{L}-$/u.test(display)) removeLast();
		else if (!/\p{L}[\u2010-\u2015]$/u.test(display)) {
			add(' ', { piece, start, end: start });
		}
	}
	return { display, folded, origins };
}

/** Splits ligatures and turns formula letters such as 𝑥 into plain ones. */
function toPlainCharacters(character: string): string[] {
	if (/\s/.test(character)) return [' '];
	if (character <= '~') return [character];
	return character.normalize('NFKC').replace(/\p{M}/gu, '').split('');
}

/** Always one character, so indexes stay the same. */
function fold(character: string): string {
	if (/[\u2010-\u2015\u2212]/.test(character)) return '-';
	if (/[\u2018\u2019]/.test(character)) return "'";
	if (/[\u201C\u201D]/.test(character)) return '"';
	return character.normalize('NFD').charAt(0).toLowerCase().charAt(0);
}

export function foldQuery(query: string): string {
	return joinPieces([{ text: query, endsLine: false }]).folded.trim();
}

/** The text around a match, cut between words. */
export function readContext(
	display: string,
	start: number,
	end: number
): { before: string; after: string } {
	const before = display.slice(Math.max(start - CONTEXT_LENGTH, 0), start);
	const after = display.slice(end, end + CONTEXT_LENGTH);
	const isBeforeCut = start > CONTEXT_LENGTH;
	const isAfterCut = end + CONTEXT_LENGTH < display.length;
	return {
		before: isBeforeCut ? before.replace(/^\S*\s/, '… ') : before,
		after: isAfterCut ? after.replace(/\s\S*$/, ' …') : after
	};
}

/** Indexes in `folded` where matches start. */
export function findMatches(folded: string, foldedQuery: string): number[] {
	const starts: number[] = [];
	if (foldedQuery === '') return starts;
	let start = folded.indexOf(foldedQuery);
	while (start !== -1) {
		starts.push(start);
		start = folded.indexOf(foldedQuery, start + foldedQuery.length);
	}
	return starts;
}
