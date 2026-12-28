import { expect, test } from 'vitest';
import type { Section } from '../api';
import {
	buildTree,
	clampDepths,
	findSectionPath,
	type SectionNode
} from './section-tree';

function section(title: string, depth: number, page: number): Section {
	const start = { page, pageFraction: 0 };
	return { id: page, title, depth, ...start, mark: null, note: null, exercises: [] };
}

const sections = [
	section('Preface', 0, 1),
	section('One', 0, 5),
	section('One A', 1, 6),
	section('One A deep', 2, 7),
	section('One B', 1, 9),
	section('Two', 0, 12)
];

function toTitles(nodes: SectionNode[]): unknown[] {
	return nodes.map(({ section, children }) => [section.title, toTitles(children)]);
}

test('nests sections by depth', () => {
	expect(toTitles(buildTree(sections))).toEqual([
		['Preface', []],
		[
			'One',
			[
				['One A', [['One A deep', []]]],
				['One B', []]
			]
		],
		['Two', []]
	]);
});

test('finds the open section and its chapter', () => {
	const pathAt = (page: number) =>
		findSectionPath(sections, page).map(({ title }) => title);
	expect(pathAt(8)).toEqual(['One', 'One A', 'One A deep']);
	expect(pathAt(10)).toEqual(['One', 'One B']);
	expect(pathAt(30)).toEqual(['Two']);
	expect(findSectionPath(sections.slice(1), 2)).toEqual([]);
});

test('clamps depths that skip a level', () => {
	expect(clampDepths([1, 2, 3, 0, 2, 1])).toEqual([0, 1, 2, 0, 1, 1]);
});
