import { expect, test } from 'vitest';
import { chooseScale, stepScale, toPercent } from './zoom';

const cover = { width: 250, height: 375 };
const page = { width: 500, height: 700 };
const book = [cover, page, page];

test('automatic zoom fits a typical page, not the cover', () => {
	expect(chooseScale({ kind: 'automatic' }, book, 400)).toBe(0.8);
});

test('automatic zoom stops growing on a wide window', () => {
	expect(chooseScale({ kind: 'automatic' }, book, 1900)).toBe(1.8);
});

test('fixed zoom ignores the window', () => {
	expect(chooseScale({ kind: 'fixed', scale: 3 }, book, 400)).toBe(3);
});

test('zoom steps stay between 25% and 500%', () => {
	expect(stepScale(1, 'in')).toBeCloseTo(1.2);
	expect(stepScale(1.2, 'out')).toBeCloseTo(1);
	expect(toPercent(stepScale(6.6, 'in'))).toBe(500);
	expect(toPercent(stepScale(0.34, 'out'))).toBe(25);
});
