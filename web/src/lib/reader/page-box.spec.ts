import { expect, test } from 'vitest';
import type { Highlight, PageBox } from '../api';
import { findHighlightAt, joinLines, toPageBox } from './page-box';

test('measures boxes in fractions of the page', () => {
	const page = { left: 100, top: 50, right: 300, bottom: 450 };
	const inside = { left: 150, top: 150, right: 200, bottom: 250 };
	expect(toPageBox(inside, 3, page)).toEqual({
		page: 3,
		left: 0.25,
		top: 0.25,
		width: 0.25,
		height: 0.25
	});
	const pastTheEdge = { left: 0, top: 250, right: 400, bottom: 500 };
	expect(toPageBox(pastTheEdge, 3, page)).toEqual({
		page: 3,
		left: 0,
		top: 0.5,
		width: 1,
		height: 0.5
	});
});

test('joins the pieces of a line but not columns or other lines', () => {
	const word = { left: 0, top: 0, right: 40, bottom: 10 };
	const subscript = { left: 41, top: 5, right: 45, bottom: 12 };
	const otherColumn = { left: 100, top: 0, right: 140, bottom: 10 };
	const nextLine = { left: 100, top: 14, right: 130, bottom: 24 };
	expect(joinLines([word, subscript, otherColumn, nextLine])).toEqual([
		{ left: 0, top: 0, right: 45, bottom: 12 },
		otherColumn,
		nextLine
	]);
});

test('picks the smallest highlight at a point', () => {
	const area: PageBox = { page: 1, left: 0.1, top: 0.1, width: 0.8, height: 0.8 };
	const line: PageBox = { page: 1, left: 0.2, top: 0.2, width: 0.3, height: 0.05 };
	const highlights: Highlight[] = [
		{ id: 1, color: 'blue', note: null, shape: { kind: 'area', box: area } },
		{
			id: 2,
			color: 'pink',
			note: null,
			shape: { kind: 'text', text: 'words', boxes: [line] }
		}
	];
	const idAt = (page: number, x: number, y: number) =>
		findHighlightAt(highlights, page, x, y)?.id;
	expect(idAt(1, 0.3, 0.22)).toBe(2);
	expect(idAt(1, 0.3, 0.5)).toBe(1);
	expect(idAt(1, 0.05, 0.5)).toBeUndefined();
	expect(idAt(2, 0.3, 0.22)).toBeUndefined();
});
