import { expect, test } from 'vitest';
import { findHeading, readLinkTarget, readTop } from './link-target';

test.each([
	{ destination: [0, { name: 'XYZ' }, 72, 615, null], top: 615 },
	{ destination: [0, { name: 'XYZ' }, null, null, null], top: null },
	{ destination: [0, { name: 'FitH' }, 644], top: 644 },
	{ destination: [0, { name: 'FitR' }, 10, 20, 30, 40], top: 40 },
	{ destination: [0, { name: 'FitV' }, 50], top: null },
	{ destination: [0, { name: 'Fit' }], top: null }
])('top of $destination is $top', ({ destination, top }) => {
	expect(readTop(destination)).toBe(top);
});

test('a link leads to a website, a place in the book or nowhere', () => {
	expect(readLinkTarget({ url: 'https://example.com/' })).toEqual({
		kind: 'website',
		url: 'https://example.com/'
	});
	expect(readLinkTarget({ dest: 'chapter-2' })).toEqual({
		kind: 'destination',
		destination: 'chapter-2'
	});
	expect(readLinkTarget({ url: null, dest: null })).toBeNull();
});

test('finds a heading, not the page header or the chapter number', () => {
	const header = { text: '2.2 Simple types 35', top: 660, height: 10 };
	const chapterNumber = { text: '2', top: 620, height: 17 };
	const heading = { text: '2.2 Simple types', top: 400, height: 11 };
	const lines = [header, chapterNumber, heading];
	expect(findHeading(lines, '2.2 Simple types')).toBe(heading);
	expect(findHeading(lines, '2.3 Church-typing')).toBeNull();
});
