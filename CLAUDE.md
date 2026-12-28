# Textbook manager

Svelte 5, SvelteKit and TypeScript.

## Workflow
- Look up unfamiliar Svelte or SvelteKit APIs with the Svelte MCP `get-documentation`
  tool instead of relying on memory.
- After editing a Svelte file, run `svelte-autofixer` until it reports no issues.
- Then run `npm run format`, `npm run check`, `npm run lint` and `npm test`, and fix
  all errors. A Stop hook blocks finishing while `check` or `lint` fails.

## Svelte
- Use runes only. No Svelte 4 syntax: no `export let`, `$:`, `on:click` or `<slot>`.
- Compute values with `$derived`. Use `$effect` only as a last resort, and never to
  update state.
- Assume props change: derive values from them with `$derived`.
- Key every `{#each}` with a unique id, never the index.
- Share state with `createContext` or classes with `$state` fields, not stores.
