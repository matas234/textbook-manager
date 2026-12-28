<script lang="ts">
	import Icon from './Icon.svelte';
	import { theme } from './theme.svelte';
</script>

<button
	type="button"
	class="quiet icon"
	aria-label="Dark mode"
	title="Dark mode"
	aria-pressed={theme.name === 'dark'}
	onclick={() => theme.toggle()}
>
	<Icon name={theme.name === 'dark' ? 'sun' : 'moon'} />
</button>
