<script lang="ts">
	import type { BookSearch, Match } from './book-search.svelte';
	import { isFindShortcut } from './find-shortcut';

	interface Props {
		search: BookSearch;
		onfollow: (match: Match) => void;
	}

	let { search, onfollow }: Props = $props();

	const summary = $derived.by(() => {
		const count = search.matches.length;
		const matches = count === 1 ? '1 match' : `${count} matches`;
		switch (search.status) {
			case 'idle':
				return 'Type at least two letters.';
			case 'searching':
				return `Searching… ${matches}`;
			case 'finished':
				return matches;
			case 'too-many-matches':
				return `The first ${matches}`;
			case 'failed':
				return 'The search failed.';
		}
	});

	function focusOnFind(input: HTMLInputElement) {
		const focus = () => {
			input.focus();
			input.select();
		};
		const focusAgain = (event: KeyboardEvent) => {
			if (isFindShortcut(event)) focus();
		};
		focus();
		window.addEventListener('keydown', focusAgain);
		return () => window.removeEventListener('keydown', focusAgain);
	}
</script>

<search aria-label="Search">
	<div class="top">
		<input
			type="search"
			aria-label="Search in the book"
			placeholder="Search in the book"
			value={search.query}
			oninput={(event) => search.search(event.currentTarget.value)}
			{@attach focusOnFind}
		/>
		<p role="status">{summary}</p>
	</div>
	<ul>
		{#each search.matches as match (match.key)}
			<li>
				<button
					type="button"
					aria-current={search.selected?.key === match.key ? 'true' : undefined}
					onclick={() => onfollow(match)}
				>
					<span class="location">Page {match.page}</span>
					<span class="snippet">
						{match.before}<mark>{match.text}</mark>{match.after}
					</span>
				</button>
			</li>
		{/each}
	</ul>
</search>

<style>
	search {
		flex: none;
		width: 21rem;
		overflow-y: auto;
		font-size: 0.9rem;
		border-right: 1px solid var(--border);
		background: var(--surface);
	}

	.top {
		position: sticky;
		top: 0;
		padding: 0.5rem;
		border-bottom: 1px solid var(--border);
		background: var(--surface);
	}

	input {
		width: 100%;
	}

	p {
		margin: 0.4rem 0 0;
		color: var(--muted);
		font-size: 0.8rem;
	}

	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li {
		content-visibility: auto;
		contain-intrinsic-height: auto 4.5rem;
	}

	button {
		display: block;
		width: 100%;
		padding: 0.5rem 0.75rem;
		border: 0;
		border-bottom: 1px solid var(--border);
		border-radius: 0;
		text-align: left;
	}

	button[aria-current] {
		background: var(--selected);
	}

	.location {
		display: block;
		color: var(--muted);
		font-size: 0.8rem;
	}

	.snippet {
		overflow-wrap: anywhere;
	}

	mark {
		background: var(--highlight-yellow);
		color: inherit;
	}

	@media (max-width: 640px) {
		search {
			position: absolute;
			inset: 0;
			z-index: 2;
			width: auto;
			border: 0;
		}
	}
</style>
