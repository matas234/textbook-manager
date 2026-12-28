import { expect, test } from 'vitest';
import { fillPositions } from './section-drafts';

test('gives entries without a place the next or the last known one', () => {
	const drafts = fillPositions([
		{ title: 'Part I', depth: 0, position: null },
		{ title: 'One', depth: 1, position: { page: 4, pageFraction: 0.5 } },
		{ title: 'Website', depth: 0, position: null }
	]);
	expect(drafts).toEqual([
		{ id: null, title: 'Part I', depth: 0, page: 4, pageFraction: 0.5 },
		{ id: null, title: 'One', depth: 1, page: 4, pageFraction: 0.5 },
		{ id: null, title: 'Website', depth: 0, page: 4, pageFraction: 0.5 }
	]);
});
