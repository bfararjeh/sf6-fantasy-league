<script module>
	let cachedWorldSvg = '';
	/** @type {Promise<string> | null} */
	let worldSvgPromise = null;
</script>

<script>
	import { highlightWorldSvg } from '$lib/utils/misc.js';

	/** @type {{ region?: string, compact?: boolean }} */
	let { region = '', compact = false } = $props();

	let rawSvg = $state(cachedWorldSvg);

	$effect(() => {
		if (typeof fetch === 'undefined' || rawSvg) return;
		if (cachedWorldSvg) {
			rawSvg = cachedWorldSvg;
			return;
		}
		let cancelled = false;
		if (!worldSvgPromise) {
			worldSvgPromise = fetch('/images/world.svg')
				.then((r) => {
					if (!r.ok) throw new Error(`HTTP ${r.status}`);
					return r.text();
				})
				.then((txt) => {
					cachedWorldSvg = txt;
					return txt;
				})
				.catch((err) => {
					worldSvgPromise = null;
					throw err;
				});
		}
		worldSvgPromise
			.then((txt) => {
				if (!cancelled) rawSvg = txt;
			})
			.catch(() => {});
		return () => {
			cancelled = true;
		};
	});

	let renderedSvg = $derived(rawSvg ? highlightWorldSvg(rawSvg, region) : '');
</script>

<!-- markup -->
<div
	class="flex aspect-2000/857 max-w-full items-center justify-center overflow-hidden {compact
		? 'w-56 sm:w-64 lg:w-80 2xl:w-96'
		: 'w-150'}"
>
	{#if renderedSvg}
		<!-- eslint-disable-next-line svelte/no-at-html-tags -->
		{@html renderedSvg}
	{/if}
</div>
<!-- end of markup -->
