<script>
// @ts-nocheck
	import { highlightWorldSvg } from "$lib/utils/misc.js";

	let { region = "" } = $props();

	let rawSvg = $state(cachedWorldSvg);

	$effect(() => {
		if (typeof fetch === "undefined" || rawSvg) return;
		if (cachedWorldSvg) {
			rawSvg = cachedWorldSvg;
			return;
		}
		fetch("/images/world.svg")
			.then((r) => r.text())
			.then((txt) => {
				cachedWorldSvg = txt;
				rawSvg = txt;
			})
			.catch(() => {});
	});

	let renderedSvg = $derived(rawSvg ? highlightWorldSvg(rawSvg, region) : "");
</script>

<script module>
// @ts-nocheck
	let cachedWorldSvg = "";
</script>

<!-- markup -->
<div class="w-[600px] max-w-full aspect-[2000/857] flex items-center justify-center overflow-hidden">
	{#if renderedSvg}
		{@html renderedSvg}
	{/if}
</div>
<!-- end of markup -->
