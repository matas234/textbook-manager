import { expect, test } from 'vitest';
import { addSections, parseContents, type Chapter } from './contents';
import type { OutlineEntry } from './outline';

test('parses numbered, unnumbered and appendix lines', () => {
	const lines = [
		'Contents ix',
		'Foreword xiii',
		'2 Simply typed lambda calculus 33',
		'2.1 Adding types . . . . . 33',
		'3.4 The system λ2 73',
		'Exercises 66',
		'Appendix A Logic in λD 391',
		'A.1 Constructive propositional logic 391'
	];
	expect(parseContents(lines)).toEqual([
		{ number: '2', title: 'Simply typed lambda calculus', printedPage: 33 },
		{ number: '2.1', title: 'Adding types', printedPage: 33 },
		{ number: '3.4', title: 'The system λ2', printedPage: 73 },
		{ number: null, title: 'Exercises', printedPage: 66 },
		{ number: 'Appendix A', title: 'Logic in λD', printedPage: 391 },
		{ number: 'A.1', title: 'Constructive propositional logic', printedPage: 391 }
	]);
});

test('joins a title that continues on the next line', () => {
	expect(parseContents(['4.2 A very long title about', 'many things 88'])).toEqual([
		{ number: '4.2', title: 'A very long title about many things', printedPage: 88 }
	]);
});

function chapter(id: string, title: string, page: number): Chapter {
	return { entry: { id, title, target: null, children: [] }, page };
}

function toTitles(entries: OutlineEntry[]): unknown[] {
	return entries.map(({ title, children }) =>
		children.length > 0 ? [title, toTitles(children)] : title
	);
}

test('puts sections under their chapters and completes cut-off titles', () => {
	const chapters = [
		chapter('0', 'Preface', 3),
		chapter('1', 'Lambda calculus', 11),
		chapter('2', 'Mathematics in', 21)
	];
	const outline = addSections(chapters, [
		{ number: '1', title: 'Lambda calculus', printedPage: 1 },
		{ number: '1.1', title: 'Terms', printedPage: 1 },
		{ number: '1.1.1', title: 'Variables', printedPage: 2 },
		{ number: '1.2', title: 'Reduction', printedPage: 5 },
		{ number: null, title: 'Exercises', printedPage: 9 },
		{ number: '2', title: 'Mathematics in λD', printedPage: 11 },
		{ number: '2.1', title: 'Equality', printedPage: 12 }
	]);
	expect(toTitles(outline)).toEqual([
		'Preface',
		[
			'1 Lambda calculus',
			[['1.1 Terms', ['1.1.1 Variables']], '1.2 Reduction', 'Exercises']
		],
		['2 Mathematics in λD', ['2.1 Equality']]
	]);
	expect(outline[2].children[0]).toEqual({
		id: '2.0',
		title: '2.1 Equality',
		target: { kind: 'heading', page: 22, text: '2.1 Equality' },
		children: []
	});
});

test('leaves the outline alone when no chapter matches', () => {
	const contents = [{ number: '1.1', title: 'Terms', printedPage: 1 }];
	expect(toTitles(addSections([chapter('0', 'Preface', 3)], contents))).toEqual([
		'Preface'
	]);
});
