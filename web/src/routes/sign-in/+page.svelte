<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { signIn } from '#lib/api.ts';

	type Status = 'idle' | 'checking' | 'wrong-passcode' | 'failed';

	let passcode = $state('');
	let status = $state<Status>('idle');

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		status = 'checking';
		try {
			const outcome = await signIn(passcode);
			if (outcome === 'signed-in') await goto(resolve('/'));
			else status = outcome;
		} catch (error) {
			console.error('Signing in failed', error);
			status = 'failed';
		}
	}
</script>

<svelte:head><title>Sign in</title></svelte:head>

<main>
	<h1>Textbooks</h1>
	<form onsubmit={submit}>
		<label for="passcode">Passcode</label>
		<input
			id="passcode"
			type="password"
			autocomplete="current-password"
			required
			bind:value={passcode}
		/>
		<button class="primary" disabled={status === 'checking'}>Sign in</button>
		<p role="alert">
			{#if status === 'wrong-passcode'}
				Wrong passcode.
			{:else if status === 'failed'}
				Could not sign in. Check that the server is running.
			{/if}
		</p>
	</form>
</main>

<style>
	main {
		max-width: 20rem;
		margin: 15vh auto 0;
		padding: 1rem;
	}

	h1 {
		margin: 0 0 1.5rem;
		font-size: 1.75rem;
	}

	form {
		display: grid;
		gap: 0.5rem;
	}

	p {
		min-height: 1.4em;
		margin: 0;
		color: var(--error);
	}
</style>
