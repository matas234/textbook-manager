<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
</script>

<main>
	<h1>{page.error?.message}</h1>
	<a href={resolve('/')}>Library</a>
</main>

<style>
	main {
		padding: 2rem;
	}
</style>
