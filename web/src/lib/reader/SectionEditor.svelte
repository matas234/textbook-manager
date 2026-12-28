<script lang="ts">
	import { untrack } from 'svelte';
	import type { Section, SectionDraft } from '../api';
	import { clampDepths } from './section-tree';

	interface Row extends SectionDraft {
		key: number;
		hasNote: boolean;
	}

	interface Props {
		sections: Section[];
		pageCount: number;
		/** New sections start here. */
		currentPage: number;
		onsave: (sections: SectionDraft[]) => void;
		oncancel: () => void;
	}

	let { sections, pageCount, currentPage, onsave, oncancel }: Props = $props();

	let nextKey = 0;
	let rows = $state<Row[]>(
		untrack(() =>
			sections.map(({ id, title, depth, page, pageFraction, note }) => {
				const hasNote = note !== null;
				return { key: nextKey++, id, title, depth, page, pageFraction, hasNote };
			})
		)
	);
	const depths = $derived(clampDepths(rows.map(({ depth }) => depth)));

	function addRow(index: number) {
		const depth = depths[index - 1] ?? 0;
		const start = { page: currentPage, pageFraction: 0 };
		const row = {
			key: nextKey++,
			id: null,
			title: '',
			depth,
			hasNote: false,
			...start
		};
		rows.splice(index, 0, row);
	}

	function save(event: SubmitEvent) {
		event.preventDefault();
		onsave(
			rows.map(({ id, title, page, pageFraction }, index) => ({
				id,
				title: title.trim(),
				depth: depths[index],
				page,
				pageFraction
			}))
		);
	}
</script>

<form onsubmit={save}>
	<div class="actions">
		<button type="submit" class="primary">Save</button>
		<button type="button" class="quiet" onclick={oncancel}>Cancel</button>
	</div>
	<ul>
		{#each rows as row, index (row.key)}
			<li style:padding-left="{depths[index] * 0.75}rem">
				<input
					class="title"
					aria-label="Title"
					required
					pattern=".*\S.*"
					bind:value={row.title}
				/>
				<input
					class="page"
					type="number"
					aria-label="Start page"
					required
					min="1"
					max={pageCount}
					bind:value={row.page}
					oninput={() => (row.pageFraction = 0)}
				/>
				<div class="row-actions">
					<button
						type="button"
						class="quiet"
						aria-label="Move out"
						title="Move out"
						disabled={depths[index] === 0}
						onclick={() => (row.depth = depths[index] - 1)}
					>
						←
					</button>
					<button
						type="button"
						class="quiet"
						aria-label="Move in"
						title="Move in"
						disabled={index === 0 || depths[index] > depths[index - 1]}
						onclick={() => (row.depth = depths[index] + 1)}
					>
						→
					</button>
					<button type="button" class="quiet" onclick={() => addRow(index + 1)}>
						Add below
					</button>
					<button
						type="button"
						class="quiet"
						disabled={row.hasNote}
						title={row.hasNote ? 'Delete its note first' : undefined}
						onclick={() => rows.splice(index, 1)}
					>
						Delete
					</button>
				</div>
			</li>
		{/each}
	</ul>
	{#if rows.length === 0}
		<button type="button" onclick={() => addRow(0)}>Add a section</button>
	{/if}
</form>

<style>
	.actions {
		position: sticky;
		top: 0;
		display: flex;
		gap: 0.5rem;
		padding: 0.5rem;
		background: var(--surface);
	}

	ul {
		margin: 0;
		padding: 0 0.5rem;
		list-style: none;
	}

	li {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem;
		padding-block: 0.4rem;
		border-bottom: 1px solid var(--border);
	}

	.title {
		flex: 1;
		min-width: 0;
	}

	.page {
		width: 4.5rem;
	}

	.row-actions {
		display: flex;
		flex-basis: 100%;
		gap: 0.25rem;
	}

	.row-actions button {
		min-height: 1.75rem;
		font-size: 0.8rem;
	}
</style>
