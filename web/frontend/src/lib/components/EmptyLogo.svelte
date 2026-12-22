<script>
// @ts-nocheck
	let { scale = 1 } = $props();
</script>

<!-- markup -->
<div class="flex items-center justify-center w-full py-6">
	<img
		src="/images/empty_logo.png"
		alt="Empty"
		style="width:{100 * scale}px; height:{100 * scale}px; opacity:0.35;"
		class="object-contain select-none pointer-events-none"
	/>
</div>
<!-- end of markup -->
