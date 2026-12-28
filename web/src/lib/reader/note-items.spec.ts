import { expect, test } from 'vitest';
import type { Highlight, Section } from '../api';
import { listNoteItems } from './note-items';

function section(id: number, page: number, note: string | null): Section {
	const start = { page, pageFraction: 0 };
	return { id, title: '', depth: 0, ...start, mark: null, note, exercises: [] };
}

function highlight(id: number, page: number, top: number): Highlight {
	const box = { page, left: 0, top, width: 0.5, height: 0.1 };
	return { id, color: 'yellow', note: null, shape: { kind: 'area', box } };
}

test('lists highlights and section notes in book order', () => {
	const sections = [section(1, 1, 'note'), section(2, 3, null), section(3, 5, null)];
	const highlights = [highlight(1, 5, 0.4), highlight(2, 1, 0.7), highlight(3, 1, 0.2)];
	const keys = listNoteItems(sections, highlights, { kind: 'section', id: 3 }).map(
		({ key }) => key
	);
	expect(keys).toEqual([
		'section-1',
		'highlight-3',
		'highlight-2',
		'section-3',
		'highlight-1'
	]);
});
