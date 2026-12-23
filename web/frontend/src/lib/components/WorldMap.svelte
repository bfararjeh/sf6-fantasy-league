<script module>
	let cachedWorldSvg = '';
</script>

<script>
	import { highlightWorldSvg } from '$lib/utils/misc.js';

	/** @type {{ region?: string }} */
	let { region = '' } = $props();

	let rawSvg = $state(cachedWorldSvg);

	$effect(() => {
		if (typeof fetch === 'undefined' || rawSvg) return;
		if (cachedWorldSvg) {
			rawSvg = cachedWorldSvg;
			return;
		}
		fetch('/images/world.svg')
			.then((r) => r.text())
			.then((txt) => {
				cachedWorldSvg = txt;
				rawSvg = txt;
			})
			.catch(() => {});
	});

	let renderedSvg = $derived(rawSvg ? highlightWorldSvg(rawSvg, region) : '');
</script>

<!-- markup -->
<div
	class="flex aspect-[2000/857] w-[600px] max-w-full items-center justify-center overflow-hidden"
>
	{#if renderedSvg}
		<!-- eslint-disable-next-line svelte/no-at-html-tags -->
		{@html renderedSvg}
	{/if}
</div>
<!-- end of markup -->
