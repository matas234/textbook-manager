import type { Highlight, Section } from '../api';
import { boxesOf } from './page-box';

/** Tells which note is being edited. */
export type NoteTarget = { kind: 'section' | 'highlight'; id: number };

export type NoteItem = { key: string; place: number } & (
	{ kind: 'section'; section: Section } | { kind: 'highlight'; highlight: Highlight }
);

export function toKey({ kind, id }: NoteTarget): string {
	return `${kind}-${id}`;
}

/** All highlights, and sections that have a note or are getting one, in book order. */
export function listNoteItems(
	sections: Section[],
	highlights: Highlight[],
	edited: NoteTarget | null
): NoteItem[] {
	const editedKey = edited && toKey(edited);
	const sectionItems = sections
		.map((section): NoteItem => {
			const place = section.page + section.pageFraction;
			const key = toKey({ kind: 'section', id: section.id });
			return { kind: 'section', key, place, section };
		})
		.filter(
			(item) => item.key === editedKey || (item.kind === 'section' && item.section.note)
		);
	const highlightItems = highlights.map((highlight): NoteItem => {
		const [{ page, top }] = boxesOf(highlight);
		const key = toKey({ kind: 'highlight', id: highlight.id });
		return { kind: 'highlight', key, place: page + top, highlight };
	});
	return [...sectionItems, ...highlightItems].sort((a, b) => a.place - b.place);
}
