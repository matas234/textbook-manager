<script lang="ts">
	import type { Highlight, Position } from '../api';
	import Icon from '../Icon.svelte';
	import { confirmDeletion } from './confirm-deletion';
	import { listNoteItems, toKey, type NoteItem, type NoteTarget } from './note-items';
	import NoteEditor from './NoteEditor.svelte';
	import NoteText from './NoteText.svelte';
	import { boxesOf } from './page-box';
	import type { Reader } from './reader.svelte';

	interface Props {
		reader: Reader;
		/** The note being edited. */
		edited: NoteTarget | null;
		onfollow: (position: Position) => void;
	}

	let { reader, edited = $bindable(), onfollow }: Props = $props();

	const sections = $derived(reader.sections);
	const highlights = $derived(reader.highlights);
	const items = $derived(listNoteItems(sections.all, highlights.all, edited));
	const editedKey = $derived(edited && toKey(edited));

	function readNote(item: NoteItem): string | null {
		return item.kind === 'section' ? item.section.note : item.highlight.note;
	}

	function saveNote(item: NoteItem, note: string) {
		return reader.save(() =>
			item.kind === 'section'
				? sections.setNote(item.section.id, note)
				: highlights.setNote(item.highlight.id, note)
		);
	}

	function edit(item: NoteItem) {
		const { id } = item.kind === 'section' ? item.section : item.highlight;
		edited = { kind: item.kind, id };
	}

	function followHighlight(highlight: Highlight) {
		const [{ page, top }] = boxesOf(highlight);
		// Some of the page above stays visible.
		onfollow({ page, pageFraction: Math.max(top - 0.1, 0) });
	}

	function deleteHighlight(highlight: Highlight) {
		if (!confirmDeletion(highlight)) return;
		void reader.save(() => highlights.delete(highlight.id));
	}
</script>

<aside aria-label="Notes">
	{#if reader.openSections.length > 0}
		<div class="add">
			<h2>Add a note to</h2>
			{#each reader.openSections as section (section.id)}
				<button
					type="button"
					class="quiet"
					onclick={() => (edited = { kind: 'section', id: section.id })}
				>
					<Icon name="plus" />
					<span>{section.title}</span>
				</button>
			{/each}
		</div>
	{/if}
	<ul>
		{#each items as item (item.key)}
			{const note = $derived(readNote(item))}
			<li>
				{#if item.kind === 'section'}
					<button
						type="button"
						class="source title"
						onclick={() => onfollow(item.section)}
					>
						{item.section.title}
					</button>
				{:else}
					{const highlight = $derived(item.highlight)}
					<button
						type="button"
						class="source quote"
						style:border-color="var(--highlight-{highlight.color})"
						onclick={() => followHighlight(highlight)}
					>
						{#if highlight.shape.kind === 'text'}
							{highlight.shape.text}
						{:else}
							Area on page {highlight.shape.box.page}
						{/if}
					</button>
				{/if}
				{#if item.key === editedKey}
					<NoteEditor
						note={note ?? ''}
						save={(text: string) => saveNote(item, text)}
						onclose={() => (edited = null)}
					/>
				{:else}
					{#if note}<NoteText text={note} />{/if}
					<div class="actions">
						<button type="button" class="quiet" onclick={() => edit(item)}>
							{note ? 'Edit note' : 'Add note'}
						</button>
						{#if item.kind === 'highlight'}
							<button
								type="button"
								class="quiet"
								onclick={() => deleteHighlight(item.highlight)}
							>
								Delete
							</button>
						{/if}
					</div>
				{/if}
			</li>
		{:else}
			<li class="empty">
				<Icon name="notes" />
				<p>No notes or highlights yet.</p>
				<p class="hint">Select text in the book to highlight it.</p>
			</li>
		{/each}
	</ul>
</aside>

<style>
	aside {
		flex: none;
		width: 24rem;
		overflow-y: auto;
		font-size: 0.9rem;
		border-left: 1px solid var(--border);
		background: var(--surface);
	}

	.add {
		--icon-size: 1rem;

		padding: 0.75rem;
		border-bottom: 1px solid var(--border);
	}

	h2 {
		margin: 0 0 0.25rem;
		color: var(--muted);
		font-size: 0.8rem;
		font-weight: 500;
	}

	.add button {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		width: 100%;
		min-height: 2rem;
		padding: 0 0.4rem;
		text-align: left;
	}

	.add button span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li {
		padding: 0.75rem;
		border-bottom: 1px solid var(--border);
		content-visibility: auto;
		contain-intrinsic-height: auto 6rem;
	}

	.empty {
		--icon-size: 2rem;

		display: grid;
		justify-items: center;
		padding: 3rem 1rem;
		border: 0;
		color: var(--muted);
	}

	.empty p {
		margin: 0.5rem 0 0;
	}

	.empty .hint {
		margin-top: 0.15rem;
		font-size: 0.8rem;
	}

	/* Highlights are not created on phones. */
	@media (pointer: coarse) {
		.hint {
			display: none;
		}
	}

	.source {
		display: block;
		width: 100%;
		margin-bottom: 0.5rem;
		padding: 0.2rem 0.5rem;
		border: 0;
		background: none;
		overflow-wrap: anywhere;
		text-align: left;
	}

	.source:hover {
		background: var(--hover);
	}

	.title {
		padding-left: 0;
		font-weight: 600;
	}

	.quote {
		border-left: 4px solid;
		border-radius: 0;
		color: var(--muted);
	}

	.actions {
		display: flex;
		gap: 0.25rem;
		margin-top: 0.25rem;
	}

	.actions button {
		min-height: 1.75rem;
		padding: 0 0.5rem;
		color: var(--muted);
		font-size: 0.8rem;
	}

	@media (max-width: 640px) {
		aside {
			position: absolute;
			inset: 0;
			z-index: 2;
			width: auto;
			border: 0;
		}
	}
</style>
