<script>
	/** @type {{ scale?: number }} */
	let { scale = 1 } = $props();
</script>

<!-- markup -->
<div class="flex w-full items-center justify-center py-6">
	<img
		src="/images/empty_logo.png"
		alt="Empty"
		style="width:{100 * scale}px; height:{100 * scale}px; opacity:0.35;"
		class="pointer-events-none object-contain select-none"
	/>
</div>
<!-- end of markup -->
