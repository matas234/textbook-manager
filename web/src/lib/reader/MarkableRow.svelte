<script lang="ts">
	import type { Mark } from '../api';
	import Icon from '../Icon.svelte';

	interface Props {
		title: string;
		mark: Mark | null;
		/** The mark of the section around this, which applies when unmarked. */
		outerMark?: Mark | null;
		/** What is being read. */
		isCurrent?: boolean;
		/** Contains what is being read. */
		isOpen?: boolean;
		onfollow: () => void;
		onmark: (mark: Mark | null) => void;
	}

	let {
		title,
		mark: ownMark,
		outerMark = null,
		isCurrent = false,
		isOpen = false,
		onfollow,
		onmark
	}: Props = $props();

	const MARKS = [
		{ mark: 'done', label: 'Done', icon: 'check' },
		{ mark: 'skipped', label: 'Skipped', icon: 'skip' }
	] as const;
</script>

<span class={['row', { current: isCurrent, open: isOpen }]}>
	<button
		type="button"
		class="title"
		aria-current={isCurrent ? 'location' : undefined}
		onclick={onfollow}
	>
		{title}
	</button>
	{#each MARKS as { mark, label, icon } (mark)}
		{const isMarked = $derived(ownMark === mark)}
		{const isInherited = $derived(ownMark === null && outerMark === mark)}
		<button
			type="button"
			class={['mark', mark, { inherited: isInherited }]}
			aria-label={label}
			aria-pressed={isMarked}
			title={isInherited ? `${label}, like the chapter` : label}
			onclick={() => onmark(isMarked ? null : mark)}
		>
			<Icon name={icon} />
		</button>
	{/each}
</span>

<style>
	.row {
		display: flex;
		flex: 1;
		align-items: center;
		min-width: 0;
		border-radius: 6px;
	}

	.row:hover {
		background: var(--hover);
	}

	/* A closed chapter stands in for the section being read inside it. */
	.current,
	:global(details:not([open]) > summary) > .open {
		background: var(--selected);
	}

	.current .title,
	:global(details:not([open]) > summary) > .open .title {
		color: var(--accent);
		font-weight: 600;
	}

	button,
	button:hover {
		min-height: 1.8rem;
		border: 0;
		background: none;
	}

	.title {
		flex: 1;
		min-width: 0;
		padding: 0.2rem 0.4rem;
		line-height: 1.3;
		overflow-wrap: anywhere;
		text-align: left;
	}

	.mark {
		display: grid;
		flex: none;
		place-items: center;
		width: 1.75rem;
		padding: 0;
		color: var(--muted);
		opacity: 0;
	}

	.row:hover .mark,
	.row:focus-within .mark,
	.mark.inherited,
	.mark[aria-pressed='true'] {
		opacity: 1;
	}

	.mark:hover {
		color: var(--text);
	}

	.done {
		--mark-color: var(--done);
	}

	.skipped {
		--mark-color: var(--skipped);
	}

	.inherited {
		color: color-mix(in srgb, var(--mark-color) 55%, transparent);
	}

	.mark[aria-pressed='true'] {
		color: var(--mark-color);
	}

	@media (hover: none) {
		.mark {
			opacity: 0.5;
		}

		button,
		button:hover {
			min-height: 2.5rem;
		}

		.mark {
			width: 2.5rem;
		}
	}
</style>
