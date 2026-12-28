<script lang="ts">
	import { resolve } from '$app/paths';
	import { formatSize } from '#lib/format.ts';
	import ExerciseBar from '#lib/ExerciseBar.svelte';
	import ProgressBar from '#lib/ProgressBar.svelte';
	import ThemeButton from '#lib/ThemeButton.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>Library</title></svelte:head>

<main>
	<header>
		<h1>Library</h1>
		<ThemeButton />
	</header>
	{#if data.books.length === 0}
		<p>No books yet. Copy PDFs into the library folder and reload this page.</p>
	{:else}
		<ul>
			{#each data.books as book (book.id)}
				<li>
					<a href={resolve('/books/[id]', { id: book.id })}>
						<span class="title">{book.title}</span>
						<span class="details">
							{#if book.position}page {book.position.page} ·{:else}not started ·{/if}
							{formatSize(book.size)}
						</span>
						<span class="progress">
							{#if book.progress}<ProgressBar progress={book.progress} />{/if}
							{#if book.exerciseCounts}
								<ExerciseBar counts={book.exerciseCounts} />
							{/if}
						</span>
					</a>
				</li>
			{/each}
		</ul>
	{/if}
</main>

<style>
	main {
		max-width: 68rem;
		margin: 0 auto;
		padding: 2rem 1.25rem;
	}

	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 1.5rem;
	}

	h1 {
		margin: 0;
		font-size: 1.75rem;
	}

	ul {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(18rem, 100%), 1fr));
		gap: 1rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	a {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		height: 100%;
		min-height: 9rem;
		padding: 1rem;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--surface);
		color: inherit;
		text-decoration: none;
	}

	a:hover {
		border-color: var(--accent);
	}

	.title {
		font-size: 1.05rem;
		font-weight: 600;
		line-height: 1.3;
		overflow-wrap: anywhere;
	}

	.details {
		color: var(--muted);
		font-size: 0.875rem;
	}

	.progress {
		display: grid;
		gap: 0.6rem;
		margin-top: auto;
	}
</style>
