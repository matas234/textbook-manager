import { expect, test } from 'vitest';
import {
	findMatches,
	foldQuery,
	joinPieces,
	readContext,
	type TextPiece
} from './page-text';

function line(text: string): TextPiece {
	return { text, endsLine: true };
}

function part(text: string): TextPiece {
	return { text, endsLine: false };
}

function countMatches(pieces: TextPiece[], query: string): number {
	return findMatches(joinPieces(pieces).folded, foldQuery(query)).length;
}

test('ignores case, accents and extra spaces', () => {
	expect(countMatches([line('The  Gödel theorem')], ' the godel ')).toBe(1);
	expect(countMatches([line('Godel')], 'GÖDEL')).toBe(1);
});

test('finds text that runs over lines and pieces', () => {
	expect(countMatches([line('the chain'), line('rule')], 'chain rule')).toBe(1);
	expect(countMatches([part('deriv'), part('ative')], 'derivative')).toBe(1);
	expect(countMatches([line('a differ-'), line('ential')], 'differential')).toBe(1);
});

test('finds names split after their dash', () => {
	const lines = [line('Church\u2013'), line('Rosser')];
	expect(countMatches(lines, 'church-rosser')).toBe(1);
});

test('finds ligatures and formula letters', () => {
	expect(countMatches([line('de\uFB01nition')], 'definition')).toBe(1);
	expect(countMatches([line('f(\u{1D465}) = 1')], 'f(x)')).toBe(1);
});

test('finds printed dashes and quotes by typing plain ones', () => {
	expect(countMatches([line('Church\u2013Rosser')], 'church-rosser')).toBe(1);
	expect(countMatches([line('Newton\u2019s \u201Claw\u201D')], `newton's "law"`)).toBe(
		1
	);
});

test('cuts the text around a match between words', () => {
	const text = `${'long '.repeat(20)}match${' word'.repeat(20)}`;
	const { before, after } = readContext(text, 100, 105);
	expect(before).toBe(`… ${'long '.repeat(9)}`);
	expect(after).toBe(`${' word'.repeat(9)} …`);
	expect(readContext('a match b', 2, 7)).toEqual({ before: 'a ', after: ' b' });
});

test('finds every match once', () => {
	expect(findMatches('aaaa', 'aa')).toEqual([0, 2]);
	expect(findMatches('abc', '')).toEqual([]);
});

test('remembers where each character comes from', () => {
	const { display, origins } = joinPieces([part('\u{1D465}'), line('\uFB01n')]);
	expect(display).toBe('xfin ');
	expect(origins.slice(0, 4)).toEqual([
		{ piece: 0, start: 0, end: 2 },
		{ piece: 1, start: 0, end: 1 },
		{ piece: 1, start: 0, end: 1 },
		{ piece: 1, start: 1, end: 2 }
	]);
});
