import type { Section } from '../api';

export interface SectionNode {
	section: Section;
	children: SectionNode[];
}

export function buildTree(sections: Section[]): SectionNode[] {
	const chapters: SectionNode[] = [];
	/** Nodes that a following, deeper section belongs to, outermost first. */
	const parents: SectionNode[] = [];
	for (const section of sections) {
		const node: SectionNode = { section, children: [] };
		parents.length = Math.min(parents.length, section.depth);
		(parents.at(-1)?.children ?? chapters).push(node);
		parents.push(node);
	}
	return chapters;
}

/** The section open on `page` and everything it is part of, outermost first. */
export function findSectionPath(sections: Section[], page: number): Section[] {
	const lastIndex = sections.findLastIndex((section) => section.page <= page);
	const path: Section[] = [];
	for (const section of sections.slice(0, lastIndex + 1).reverse()) {
		if (path.length === 0 || section.depth < path[0].depth) path.unshift(section);
	}
	return path;
}

/** Moves sections up that are more than one level below the section before them. */
export function clampDepths(depths: number[]): number[] {
	let deepestAllowed = 0;
	return depths.map((depth) => {
		const clamped = Math.min(depth, deepestAllowed);
		deepestAllowed = clamped + 1;
		return clamped;
	});
}
