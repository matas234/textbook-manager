<script lang="ts">
	import type { ExerciseCounts } from './api';
	import Bar from './Bar.svelte';
	import { formatExerciseCounts } from './format';

	interface Props {
		counts: ExerciseCounts;
	}

	let { counts }: Props = $props();

	const shares = $derived({
		done: counts.done / counts.total,
		skipped: counts.skipped / counts.total
	});
	const details = $derived(formatExerciseCounts(counts));
</script>

<span class="exercises">
	<Bar progress={shares} label="Exercises: {details}" />
	<span class="details">Exercises: {details}</span>
</span>

<style>
	.exercises {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}

	.exercises :global(.bar) {
		flex: none;
	}

	.details {
		color: var(--muted);
		font-size: 0.8rem;
	}
</style>
