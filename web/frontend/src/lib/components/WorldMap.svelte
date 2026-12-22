<script>
// @ts-nocheck
	import { highlightWorldSvg } from "$lib/utils/misc.js";

	let { region = "" } = $props();

	let rawSvg = $state("");

	$effect(() => {
		if (typeof fetch === "undefined") return;
		if (!rawSvg) {
			fetch("/images/world.svg")
				.then((r) => r.text())
				.then((txt) => {
					rawSvg = txt;
				})
				.catch(() => {});
		}
	});

	let renderedSvg = $derived(rawSvg ? highlightWorldSvg(rawSvg, region) : "");
</script>

<!-- markup -->
<div class="w-[600px] max-w-full aspect-[2000/857] flex items-center justify-center overflow-hidden">
	{#if renderedSvg}
		{@html renderedSvg}
	{/if}
</div>
<!-- end of markup -->
