<script lang="ts">
	import type { Progress } from './api';
	import Bar from './Bar.svelte';
	import { formatShare } from './format';

	interface Props {
		progress: Progress;
	}

	let { progress }: Props = $props();

	const total = $derived(formatShare(progress.done + progress.skipped));
	const details = $derived(
		`${formatShare(progress.done)} done, ${formatShare(progress.skipped)} skipped`
	);
</script>

<span class="progress">
	<Bar {progress} label={details} />
	<span class="total">{total}</span>
</span>

<style>
	.progress {
		display: flex;
		gap: 0.6rem;
		align-items: center;
	}

	.total {
		min-width: 2.75rem;
		text-align: right;
		color: var(--muted);
		font-size: 0.875rem;
	}
</style>
