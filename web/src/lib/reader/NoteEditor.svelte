<script lang="ts">
	import { untrack } from 'svelte';
	import { DelayedSaver, type SaveOutcome } from './delayed-saver';
	import NoteText from './NoteText.svelte';

	interface Props {
		note: string;
		save: (note: string) => Promise<SaveOutcome>;
		onclose: () => void;
	}

	let { note, save, onclose }: Props = $props();

	// Not derived: a save that finishes while typing must not reset the text.
	let text = $state(untrack(() => note));
	const saver = new DelayedSaver((latest: string) => save(latest));

	function startEditing(textarea: HTMLTextAreaElement) {
		textarea.focus();
		return () => void saver.saveNow();
	}

	async function close() {
		if ((await saver.saveNow()) === 'saved') onclose();
	}

	function saveWhenHidden() {
		if (document.visibilityState === 'hidden') void saver.saveNow();
	}
</script>

<svelte:window onpagehide={() => void saver.saveNow()} />
<svelte:document onvisibilitychange={saveWhenHidden} />

<textarea
	aria-label="Note"
	placeholder="Markdown, $formulas$ and ``` code"
	rows="6"
	bind:value={text}
	oninput={() => saver.schedule(text)}
	{@attach startEditing}></textarea>
{#if text.trim() !== ''}
	<div class="preview"><NoteText {text} /></div>
{/if}
<button type="button" onclick={close}>Close editor</button>

<style>
	textarea {
		display: block;
		width: 100%;
		padding: 0.5rem;
		font-family: ui-monospace, Consolas, monospace;
		font-size: 0.9rem;
		resize: vertical;
		field-sizing: content;
	}

	.preview {
		margin: 0.5rem 0;
		padding: 0.5rem;
		border: 1px dashed var(--border);
		border-radius: 6px;
	}

	button {
		margin-top: 0.5rem;
	}
</style>
