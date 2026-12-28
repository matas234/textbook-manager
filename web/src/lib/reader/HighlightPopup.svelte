<script lang="ts">
	import type { Color, Highlight } from '../api';
	import ColorPicker from './ColorPicker.svelte';
	import { confirmDeletion } from './confirm-deletion';
	import type { Reader } from './reader.svelte';

	interface Props {
		reader: Reader;
		onnote: (highlight: Highlight) => void;
	}

	let { reader, onnote }: Props = $props();

	const HEIGHT = 48;
	const WIDTH = 300;
	const GAP = 6;

	const popup = $derived(reader.popup);
	const highlights = $derived(reader.highlights);
	const highlight = $derived.by(() => {
		if (popup?.picked.kind !== 'saved') return null;
		const { highlightId } = popup.picked;
		return highlights.all.find(({ id }) => id === highlightId) ?? null;
	});
	let bookWidth = $state(0);
	let bookHeight = $state(0);
	const left = $derived(
		Math.max(Math.min(popup?.place.left ?? 0, bookWidth - WIDTH - GAP), GAP)
	);
	const top = $derived.by(() => {
		if (!popup) return 0;
		const below = popup.place.bottom + GAP;
		const fitsBelow = below + HEIGHT <= bookHeight;
		return fitsBelow ? below : popup.place.top - HEIGHT - GAP;
	});

	async function pickColor(color: Color) {
		if (!popup) return;
		const { picked } = popup;
		const outcome = await reader.save(() =>
			picked.kind === 'new'
				? highlights.create(color, picked.shape)
				: highlights.setColor(picked.highlightId, color)
		);
		if (outcome === 'saved') reader.closePopup();
	}

	function openNote(highlight: Highlight) {
		reader.closePopup();
		onnote(highlight);
	}

	function deleteHighlight(highlight: Highlight) {
		if (!confirmDeletion(highlight)) return;
		reader.closePopup();
		void reader.save(() => highlights.delete(highlight.id));
	}
</script>

<div class="space" bind:clientWidth={bookWidth} bind:clientHeight={bookHeight}>
	{#if popup}
		<div
			class="popup"
			role="toolbar"
			aria-label="Highlight"
			tabindex="-1"
			style:left="{left}px"
			style:top="{top}px"
			onmousedown={(event) => event.preventDefault()}
		>
			<ColorPicker current={highlight?.color ?? null} onpick={pickColor} />
			{#if highlight}
				<button type="button" class="quiet" onclick={() => openNote(highlight)}>
					Note
				</button>
				<button type="button" class="quiet" onclick={() => deleteHighlight(highlight)}>
					Delete
				</button>
			{/if}
		</div>
	{/if}
</div>

<style>
	.space {
		position: absolute;
		inset: 0;
		overflow: clip;
		pointer-events: none;
	}

	.popup {
		position: absolute;
		display: flex;
		gap: 0.4rem;
		align-items: center;
		height: 48px;
		padding: 0 0.5rem;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--surface);
		box-shadow: 0 4px 16px rgb(0 0 0 / 0.25);
		pointer-events: auto;
	}
</style>
