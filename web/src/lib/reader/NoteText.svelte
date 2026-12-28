<script lang="ts">
	interface Props {
		text: string;
	}

	let { text }: Props = $props();

	// Loaded with the first note, because KaTeX is large.
	const loading = import('./markdown');
</script>

<div class="note">
	{#await loading}
		<p class="plain">{text}</p>
	{:then { renderMarkdown }}
		<!-- eslint-disable-next-line svelte/no-at-html-tags -- renderMarkdown escapes HTML -->
		{@html renderMarkdown(text)}
	{:catch}
		<p class="plain">{text}</p>
	{/await}
</div>

<style>
	.note {
		overflow-wrap: anywhere;
	}

	.plain {
		white-space: pre-wrap;
	}

	.note :global {
		> :first-child {
			margin-top: 0;
		}

		> :last-child {
			margin-bottom: 0;
		}

		h1,
		h2,
		h3 {
			margin: 1em 0 0.5em;
			font-size: 1.05rem;
		}

		p,
		ul,
		ol,
		pre {
			margin: 0.5em 0;
		}

		ul,
		ol {
			padding-left: 1.5rem;
		}

		code {
			font-size: 0.9em;
		}

		pre {
			padding: 0.5rem;
			overflow-x: auto;
			border-radius: 6px;
			background: var(--hover);
		}

		.katex-display {
			overflow: auto hidden;
		}
	}
</style>
