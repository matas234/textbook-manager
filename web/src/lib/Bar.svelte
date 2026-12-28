<script lang="ts">
	import type { Progress } from './api';

	interface Props {
		progress: Progress;
		label: string;
	}

	let { progress, label }: Props = $props();
</script>

<span class="bar" role="img" aria-label={label} title={label}>
	<span class="done" style:width="{progress.done * 100}%"></span>
	<span class="skipped" style:width="{progress.skipped * 100}%"></span>
</span>

<style>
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
</style>
