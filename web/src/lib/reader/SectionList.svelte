<script lang="ts">
	import type { Mark, Section } from '../api';
	import Icon from '../Icon.svelte';
	import type { SectionNode } from './section-tree';
	import SectionList from './SectionList.svelte';

	interface Props {
		nodes: SectionNode[];
		/** The mark of the section around these, which applies to unmarked ones. */
		outerMark?: Mark | null;
		/** The section being read and everything it is part of, outermost first. */
		openSections: Section[];
		onfollow: (section: Section) => void;
		onmark: (section: Section, mark: Mark | null) => void;
	}

	let { nodes, outerMark = null, openSections, onfollow, onmark }: Props = $props();

	const MARKS = [
		{ mark: 'done', label: 'Done', icon: 'check' },
		{ mark: 'skipped', label: 'Skipped', icon: 'skip' }
	] as const;
</script>

{#snippet row(section: Section)}
	{const isCurrent = $derived(openSections.at(-1)?.id === section.id)}
	{const isOpen = $derived(openSections.some(({ id }) => id === section.id))}
	<span class={['row', { current: isCurrent, open: isOpen }]}>
		<button
			type="button"
			class="title"
			aria-current={isCurrent ? 'location' : undefined}
			onclick={() => onfollow(section)}
		>
			{section.title}
		</button>
		{#each MARKS as { mark, label, icon } (mark)}
			{const isMarked = $derived(section.mark === mark)}
			{const isInherited = $derived(section.mark === null && outerMark === mark)}
			<button
				type="button"
				class={['mark', mark, { inherited: isInherited }]}
				aria-label={label}
				aria-pressed={isMarked}
				title={isInherited ? `${label}, like the chapter` : label}
				onclick={() => onmark(section, isMarked ? null : mark)}
			>
				<Icon name={icon} />
			</button>
		{/each}
	</span>
{/snippet}

<ul>
	{#each nodes as { section, children } (section.id)}
		<li>
			{#if children.length > 0}
				<details>
					<summary>
						<span class="chevron"><Icon name="chevron" /></span>
						{@render row(section)}
					</summary>
					<SectionList
						nodes={children}
						outerMark={section.mark ?? outerMark}
						{openSections}
						{onfollow}
						{onmark}
					/>
				</details>
			{:else}
				{@render row(section)}
			{/if}
		</li>
	{/each}
</ul>

<style>
	ul {
		--icon-size: 1rem;

		margin: 0;
		padding: 0;
		list-style: none;
	}

	li {
		padding-left: 1.25rem;
	}

	summary {
		display: flex;
		margin-left: -1.25rem;
		cursor: pointer;
	}

	.chevron {
		display: grid;
		flex: none;
		place-items: center;
		width: 1.25rem;
		color: var(--muted);
	}

	details[open] > summary .chevron {
		rotate: 90deg;
	}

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
	details:not([open]) > summary .open {
		background: var(--selected);
	}

	.current .title,
	details:not([open]) > summary .open .title {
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
