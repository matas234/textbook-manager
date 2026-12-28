<script lang="ts">
	import type { Highlight, Position } from '#lib/api.ts';
	import HighlightPopup from '#lib/reader/HighlightPopup.svelte';
	import type { NoteTarget } from '#lib/reader/note-items.ts';
	import NotesPanel from '#lib/reader/NotesPanel.svelte';
	import { Reader } from '#lib/reader/reader.svelte.ts';
	import ReaderToolbar from '#lib/reader/ReaderToolbar.svelte';
	import SectionsPanel from '#lib/reader/SectionsPanel.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const reader = $derived(new Reader(data.book, data.sectionList, data.highlights));
	const status = $derived(reader.status);
	let outlineIsOpen = $state(false);
	let notesAreOpen = $state(false);
	let editedNote = $state.raw<NoteTarget | null>(null);
	let windowWidth = $state(0);
	const panelsCoverBook = $derived(windowWidth <= 640);

	function toggleOutline() {
		outlineIsOpen = !outlineIsOpen;
		if (panelsCoverBook) notesAreOpen = false;
	}

	function toggleNotes() {
		notesAreOpen = !notesAreOpen;
		if (panelsCoverBook) outlineIsOpen = false;
	}

	function editHighlightNote({ id }: Highlight) {
		editedNote = { kind: 'highlight', id };
		notesAreOpen = true;
	}

	function followFromPanel({ page, pageFraction }: Position) {
		if (panelsCoverBook) {
			outlineIsOpen = false;
			notesAreOpen = false;
		}
		reader.jumpTo({ page, pageFraction });
	}

	function cancelOnEscape(event: KeyboardEvent) {
		if (event.key !== 'Escape') return;
		reader.setSelectingArea(false);
		reader.closePopup();
	}

	function saveWhenHidden() {
		if (document.visibilityState === 'hidden') reader.savePositionNow();
	}
</script>

<svelte:head><title>{data.book.title}</title></svelte:head>
<svelte:window
	bind:innerWidth={windowWidth}
	onpagehide={reader.savePositionNow}
	onkeydown={cancelOnEscape}
/>
<svelte:document onvisibilitychange={saveWhenHidden} />

<div class="reader">
	<ReaderToolbar
		{reader}
		title={data.book.title}
		pageCount={status.kind === 'open' ? status.pageCount : null}
		{outlineIsOpen}
		{notesAreOpen}
		ontoggleoutline={toggleOutline}
		ontogglenotes={toggleNotes}
	/>
	{#if reader.savingFailed}
		<p class="failure" role="alert">Not saved. Check that the server is running.</p>
	{/if}
	<div class="content">
		{#if outlineIsOpen && status.kind === 'open' && reader.sectionsAreReady}
			<SectionsPanel {reader} pageCount={status.pageCount} onfollow={followFromPanel} />
		{/if}
		<div class="book">
			<!-- svelte-ignore a11y_no_noninteractive_tabindex (keyboard scrolling) -->
			<div
				class="pages"
				role="region"
				aria-label="Pages"
				tabindex="0"
				{@attach reader.show}
			></div>
			{#if status.kind === 'opening'}
				<p class="message" role="status">Opening… {Math.round(status.percent)}%</p>
			{:else if status.kind === 'failed'}
				<p class="message" role="alert">This book could not be opened.</p>
			{/if}
			<HighlightPopup {reader} onnote={editHighlightNote} />
		</div>
		{#if notesAreOpen}
			<NotesPanel {reader} bind:edited={editedNote} onfollow={followFromPanel} />
		{/if}
	</div>
</div>

<style>
	.reader {
		display: flex;
		flex-direction: column;
		height: 100dvh;
	}

	.content {
		position: relative;
		display: flex;
		flex: 1;
		min-height: 0;
	}

	.failure {
		margin: 0;
		padding: 0.4rem 0.75rem;
		background: var(--surface);
		color: var(--error);
	}

	.book {
		position: relative;
		flex: 1;
		min-width: 0;
	}

	.pages {
		position: absolute;
		inset: 0;
		overflow: auto;
		outline: none;
		background: var(--desk);
	}

	.message {
		position: absolute;
		inset: 30% 0 auto;
		text-align: center;
	}
</style>
