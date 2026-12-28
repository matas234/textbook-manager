<script module lang="ts">
	const PATHS = {
		area: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4',
		back: 'M9 14 4 9l5-5M4 9h10a5.5 5.5 0 0 1 0 11h-3',
		check: 'm5 12.5 4.5 4.5L19 7.5',
		chevron: 'm9 6 6 6-6 6',
		library: 'M4 4v16M9 4v16M13 5l5 15M4 20h5',
		minus: 'M5 12h14',
		moon: 'M20 14.5A8.5 8.5 0 1 1 9.5 4 7 7 0 0 0 20 14.5z',
		notes: 'M5 4h14v11l-5 5H5zM14 20v-5h5M9 9h6M9 13h3',
		outline: 'M4 6h.01M8 6h12M4 12h.01M8 12h12M4 18h.01M8 18h12',
		plus: 'M5 12h14M12 5v14',
		search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13M15.2 15.2 20 20',
		skip: 'm5 5 9 7-9 7zM19 5v14',
		sun:
			'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v2M12 20v2M2 12h2M20 12h2' +
			'M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4'
	};

	export type IconName = keyof typeof PATHS;
</script>

<script lang="ts">
	interface Props {
		name: IconName;
	}

	let { name }: Props = $props();
</script>

<svg viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[name]} /></svg>

<style>
	svg {
		display: block;
		flex: none;
		width: var(--icon-size, 1.2rem);
		height: var(--icon-size, 1.2rem);
		fill: none;
		stroke: currentColor;
		stroke-width: 1.75;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
</style>
