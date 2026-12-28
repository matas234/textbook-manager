<script lang="ts">
	import type { Exercise, Mark } from '../api';
	import Icon from '../Icon.svelte';
	import MarkableRow from './MarkableRow.svelte';

	interface Props {
		exercises: Exercise[];
		onfollow: (exercise: Exercise) => void;
		onmark: (exercise: Exercise, mark: Mark | null) => void;
	}

	let { exercises, onfollow, onmark }: Props = $props();

	let isOpen = $state(false);
	const markedCount = $derived(exercises.filter(({ mark }) => mark !== null).length);
</script>

<details bind:open={isOpen}>
	<summary>
		<span class="chevron"><Icon name="chevron" /></span>
		Exercises
		<span class="count">{markedCount} of {exercises.length}</span>
	</summary>
	<!-- A book can have thousands, so closed lists stay empty. -->
	{#if isOpen}
		<ul>
			{#each exercises as exercise (exercise.id)}
				<li>
					<MarkableRow
						title={exercise.title}
						mark={exercise.mark}
						onfollow={() => onfollow(exercise)}
						onmark={(mark: Mark | null) => onmark(exercise, mark)}
					/>
				</li>
			{/each}
		</ul>
	{/if}
</details>

<style>
	summary {
		display: flex;
		gap: 0.4rem;
		align-items: center;
		min-height: 1.8rem;
		color: var(--muted);
		cursor: pointer;
	}

	.chevron {
		display: grid;
		flex: none;
		place-items: center;
		width: 1.25rem;
	}

	details[open] > summary .chevron {
		rotate: 90deg;
	}

	.count {
		font-size: 0.8rem;
	}

	ul {
		margin: 0;
		padding: 0 0 0 1.25rem;
		list-style: none;
	}

	li {
		display: flex;
	}

	@media (hover: none) {
		summary {
			min-height: 2.5rem;
		}
	}
</style>
