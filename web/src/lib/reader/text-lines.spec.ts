import { expect, test } from 'vitest';
import { joinIntoLines, simplify } from './text-lines';

const run = (text: string, x: number, y: number, width: number, height = 11) => ({
	text,
	x,
	y,
	width,
	height
});

test('joins runs of one line, including a subscript', () => {
	const lines = joinIntoLines([
		run('9.8', 89, 129, 14),
		run('The rules for', 117, 129, 60),
		run('λ', 180, 129, 6),
		run('D', 186, 129, 8),
		run('0', 194, 126, 4, 8),
		run('203', 416, 129, 17),
		run('9.9', 89, 115, 14)
	]);
	expect(lines).toEqual([
		{ text: '9.8 The rules for λD0 203', top: 140, height: 11 },
		{ text: '9.9', top: 126, height: 11 }
	]);
});

test('puts separate accents on their letter', () => {
	const lines = joinIntoLines([
		run('a proof of B´', 100, 300, 60),
		run('ezout’s Lemma', 163, 300, 70)
	]);
	expect(lines[0].text).toBe('a proof of Bézout’s Lemma');
});

test('simplifies titles for comparing', () => {
	expect(simplify('2.4  Derivation – Rules')).toBe('24derivationrules');
});
