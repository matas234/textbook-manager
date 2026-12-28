<script lang="ts">
	import { COLORS, type Color } from '../api';

	interface Props {
		/** Null when nothing is colored yet. */
		current: Color | null;
		onpick: (color: Color) => void;
	}

	let { current, onpick }: Props = $props();
</script>

{#each COLORS as color (color)}
	<button
		type="button"
		aria-label={color}
		title={color}
		aria-pressed={color === current}
		style:background="var(--highlight-{color})"
		onclick={() => onpick(color)}
	></button>
{/each}

<style>
	button {
		flex: none;
		width: 1.75rem;
		min-height: 1.75rem;
		padding: 0;
		border-radius: 50%;
	}

	button[aria-pressed='true'] {
		border: 3px solid var(--text);
	}
</style>
