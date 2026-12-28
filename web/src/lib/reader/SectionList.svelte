<script lang="ts">
	import type { Exercise, Mark, Section } from '../api';
	import Icon from '../Icon.svelte';
	import ExerciseList from './ExerciseList.svelte';
	import MarkableRow from './MarkableRow.svelte';
	import type { SectionNode } from './section-tree';
	import SectionList from './SectionList.svelte';

	interface Props {
		nodes: SectionNode[];
		/** The mark of the section around these, which applies to unmarked ones. */
		outerMark?: Mark | null;
		/** The section being read and everything it is part of, outermost first. */
		openSections: Section[];
		onfollow: (target: Section | Exercise) => void;
		onmark: (section: Section, mark: Mark | null) => void;
		onmarkexercise: (exercise: Exercise, mark: Mark | null) => void;
	}

	let {
		nodes,
		outerMark = null,
		openSections,
		onfollow,
		onmark,
		onmarkexercise
	}: Props = $props();
</script>

{#snippet row(section: Section)}
	<MarkableRow
		title={section.title}
		mark={section.mark}
		{outerMark}
		isCurrent={openSections.at(-1)?.id === section.id}
		isOpen={openSections.some(({ id }) => id === section.id)}
		onfollow={() => onfollow(section)}
		onmark={(mark: Mark | null) => onmark(section, mark)}
	/>
{/snippet}

{#snippet exerciseList({ exercises }: Section)}
	{#if exercises.length > 0}
		<ExerciseList {exercises} {onfollow} onmark={onmarkexercise} />
	{/if}
{/snippet}

<ul>
	{#each nodes as { section, children } (section.id)}
		<li>
			{#if children.length > 0}
				<details>
					<summary>
						<span class="chevron"><Icon name="chevron" /></span>
						{@render row(section)}
					</summary>
					<SectionList
						nodes={children}
						outerMark={section.mark ?? outerMark}
						{openSections}
						{onfollow}
						{onmark}
						{onmarkexercise}
					/>
					{@render exerciseList(section)}
				</details>
			{:else}
				{@render row(section)}
				{@render exerciseList(section)}
			{/if}
		</li>
	{/each}
</ul>

<style>
	ul {
		--icon-size: 1rem;

		margin: 0;
		padding: 0;
		list-style: none;
	}

	li {
		padding-left: 1.25rem;
	}

	summary {
		display: flex;
		margin-left: -1.25rem;
		cursor: pointer;
	}

	.chevron {
		display: grid;
		flex: none;
		place-items: center;
		width: 1.25rem;
		color: var(--muted);
	}

	details[open] > summary .chevron {
		rotate: 90deg;
	}
</style>
