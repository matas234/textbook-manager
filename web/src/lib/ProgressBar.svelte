<script lang="ts">
	import type { Progress } from './api';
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

<span class="progress" title={details}>
	<span class="bar" role="img" aria-label={details}>
		<span class="done" style:width="{progress.done * 100}%"></span>
		<span class="skipped" style:width="{progress.skipped * 100}%"></span>
	</span>
	<span class="total">{total}</span>
</span>

<style>
	.progress {
		display: flex;
		gap: 0.6rem;
		align-items: center;
	}

	.bar {
		display: flex;
		flex: 1;
		height: 0.4rem;
		overflow: hidden;
		border-radius: 1rem;
		background: var(--border);
	}

	.done {
		background: var(--done);
	}

	.skipped {
		background: var(--skipped);
	}

	.total {
		min-width: 2.75rem;
		text-align: right;
		color: var(--muted);
		font-size: 0.875rem;
	}
</style>
