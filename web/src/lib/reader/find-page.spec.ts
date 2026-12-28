import { expect, test } from 'vitest';
import { findPageAt } from './find-page';

const tops = [10, 110, 310, 410];

test.each([
	{ y: 0, index: 0 },
	{ y: 109, index: 0 },
	{ y: 110, index: 1 },
	{ y: 309, index: 1 },
	{ y: 9000, index: 3 }
])('page at $y has index $index', ({ y, index }) => {
	expect(findPageAt(y, tops.length, (page) => tops[page])).toBe(index);
});
