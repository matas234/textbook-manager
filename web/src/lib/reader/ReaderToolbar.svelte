<script lang="ts">
	import { resolve } from '$app/paths';
	import Icon from '../Icon.svelte';
	import ThemeButton from '../ThemeButton.svelte';
	import type { Reader } from './reader.svelte';

	interface Props {
		reader: Reader;
		title: string;
		/** Null until the book is open. */
		pageCount: number | null;
		outlineIsOpen: boolean;
		searchIsOpen: boolean;
		notesAreOpen: boolean;
		ontoggleoutline: () => void;
		ontogglesearch: () => void;
		ontogglenotes: () => void;
	}

	let {
		reader,
		title,
		pageCount,
		outlineIsOpen,
		searchIsOpen,
		notesAreOpen,
		ontoggleoutline,
		ontogglesearch,
		ontogglenotes
	}: Props = $props();

	const isOpening = $derived(pageCount === null);

	function jumpToTypedPage(event: Event & { currentTarget: HTMLInputElement }) {
		const input = event.currentTarget;
		const page = input.valueAsNumber;
		if (input.value !== '' && input.validity.valid) reader.jumpToPage(page);
		input.value = String(reader.currentPage);
	}
</script>

<header>
	<div class="group">
		<a class="library" href={resolve('/')} aria-label="Library" title="Library">
			<Icon name="library" />
		</a>
		<button
			type="button"
			class="quiet icon"
			aria-label="Outline"
			title="Outline"
			aria-expanded={outlineIsOpen}
			disabled={!reader.sectionsAreReady}
			onclick={ontoggleoutline}
		>
			<Icon name="outline" />
		</button>
		<button
			type="button"
			class="quiet icon"
			aria-label="Search"
			title="Search (Ctrl+F)"
			aria-expanded={searchIsOpen}
			disabled={isOpening}
			onclick={ontogglesearch}
		>
			<Icon name="search" />
		</button>
	</div>
	<h1>{title}</h1>
	<div class="group">
		{#if reader.canJumpBack}
			<button
				type="button"
				class="quiet icon"
				aria-label="Back"
				title="Back to where you jumped from"
				onclick={() => reader.jumpBack()}
			>
				<Icon name="back" />
			</button>
		{/if}
		<label>
			<input
				type="number"
				aria-label="Page"
				min="1"
				max={pageCount}
				disabled={isOpening}
				value={reader.currentPage}
				onchange={jumpToTypedPage}
			/>
			<span>of {pageCount ?? '…'}</span>
		</label>
	</div>
	<fieldset class="group zoom" disabled={isOpening}>
		<button
			type="button"
			class="quiet icon"
			aria-label="Zoom out"
			title="Zoom out"
			onclick={() => reader.stepZoom('out')}
		>
			<Icon name="minus" />
		</button>
		<button
			type="button"
			class="quiet percent"
			title="Reset zoom"
			onclick={() => reader.resetZoom()}
		>
			{reader.zoomPercent}%
		</button>
		<button
			type="button"
			class="quiet icon"
			aria-label="Zoom in"
			title="Zoom in"
			onclick={() => reader.stepZoom('in')}
		>
			<Icon name="plus" />
		</button>
	</fieldset>
	<div class="group">
		<button
			type="button"
			class="quiet icon area"
			aria-label="Highlight an area"
			title="Highlight an area"
			aria-pressed={reader.isSelectingArea}
			disabled={isOpening}
			onclick={() =>
				reader.isSelectingArea
					? reader.setSelectingArea(false)
					: reader.startSelectingArea()}
		>
			<Icon name="area" />
		</button>
		<ThemeButton />
		<button
			type="button"
			class="quiet icon"
			aria-label="Notes"
			title="Notes"
			aria-expanded={notesAreOpen}
			onclick={ontogglenotes}
		>
			<Icon name="notes" />
		</button>
	</div>
</header>

<style>
	header {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		padding: 0.3rem 0.5rem;
		border-bottom: 1px solid var(--border);
		background: var(--surface);
		font-size: 0.9rem;
	}

	.group {
		display: flex;
		gap: 0.15rem;
		align-items: center;
		margin: 0;
		padding: 0;
		border: 0;
	}

	.group + .group {
		padding-left: 0.5rem;
		border-left: 1px solid var(--border);
	}

	h1 {
		flex: 1;
		min-width: 0;
		margin: 0;
		overflow: hidden;
		font-size: 0.95rem;
		font-weight: 500;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.library {
		display: grid;
		place-items: center;
		width: 2.25rem;
		height: 2.25rem;
		border-radius: 6px;
		color: inherit;
	}

	.library:hover {
		background: var(--hover);
	}

	[aria-expanded='true'],
	[aria-pressed='true'] {
		background: var(--selected);
		color: var(--accent);
	}

	label {
		color: var(--muted);
		white-space: nowrap;
	}

	input {
		width: 3.25rem;
		min-height: 1.9rem;
		color: var(--text);
		text-align: center;
		appearance: textfield;
	}

	.percent {
		min-width: 3.5rem;
		padding: 0;
	}

	/* Highlights are not created on phones. */
	@media (pointer: coarse) {
		.area {
			display: none;
		}
	}

	@media (max-width: 24rem) {
		label span {
			display: none;
		}
	}

	@media (max-width: 40rem) {
		h1,
		.zoom {
			display: none;
		}

		header {
			justify-content: space-between;
		}

		.group + .group {
			padding-left: 0;
			border: 0;
		}
	}
</style>
