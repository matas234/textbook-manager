<script lang="ts">
	import type { Exercise, Mark, Section, SectionDraft } from '../api';
	import ExerciseBar from '../ExerciseBar.svelte';
	import ProgressBar from '../ProgressBar.svelte';
	import type { Reader } from './reader.svelte';
	import SectionEditor from './SectionEditor.svelte';
	import SectionList from './SectionList.svelte';

	interface Props {
		reader: Reader;
		pageCount: number;
		onfollow: (target: Section | Exercise) => void;
	}

	let { reader, pageCount, onfollow }: Props = $props();

	const sections = $derived(reader.sections);
	let isEditing = $state(false);

	function markSection({ id }: Section, mark: Mark | null) {
		void reader.save(() => sections.setMark(id, mark));
	}

	function markExercise({ id }: Exercise, mark: Mark | null) {
		void reader.save(() => sections.setExerciseMark(id, mark));
	}

	async function saveSections(drafts: SectionDraft[]) {
		const outline = { pageCount, sections: drafts };
		const outcome = await reader.save(() => sections.replace(outline));
		if (outcome === 'saved') isEditing = false;
	}
</script>

<nav aria-label="Outline" class={{ editing: isEditing }}>
	{#if isEditing}
		<SectionEditor
			sections={sections.all}
			{pageCount}
			currentPage={reader.currentPage}
			onsave={saveSections}
			oncancel={() => (isEditing = false)}
		/>
	{:else}
		<div class="top">
			{#if sections.progress}
				<div class="progress"><ProgressBar progress={sections.progress} /></div>
			{:else}
				<p>This book has no outline.</p>
			{/if}
			<button type="button" class="quiet" onclick={() => (isEditing = true)}>
				Edit
			</button>
		</div>
		{#if sections.exerciseCounts}
			<div class="exercises"><ExerciseBar counts={sections.exerciseCounts} /></div>
		{/if}
		<SectionList
			nodes={sections.tree}
			openSections={reader.openSections}
			{onfollow}
			onmark={markSection}
			onmarkexercise={markExercise}
		/>
	{/if}
</nav>

<style>
	nav {
		flex: none;
		width: 21rem;
		padding: 0.5rem;
		overflow-y: auto;
		font-size: 0.9rem;
		border-right: 1px solid var(--border);
		background: var(--surface);
	}

	.editing {
		width: 26rem;
		padding-top: 0;
	}

	.top {
		display: flex;
		gap: 0.75rem;
		align-items: center;
		justify-content: space-between;
		padding: 0 0.25rem 0.5rem 0.5rem;
	}

	.progress {
		flex: 1;
	}

	.exercises {
		padding: 0 0.5rem 0.75rem;
	}

	p {
		margin: 0;
	}

	@media (max-width: 640px) {
		nav,
		.editing {
			position: absolute;
			inset: 0;
			z-index: 2;
			width: auto;
			border: 0;
		}
	}
</style>
