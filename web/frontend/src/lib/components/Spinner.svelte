<script>
	/** @type {{ size?: number, color?: string }} */
	let { size = 48, color = '#4200FF' } = $props();
</script>

<!-- markup -->
<div class="inline-flex items-center justify-center" style="width:{size}px; height:{size}px;">
	<svg width={size} height={size} viewBox="0 0 48 48" class="animate-spin" aria-label="Loading">
		<circle
			cx="24"
			cy="24"
			r="18"
			fill="none"
			stroke={color}
			stroke-width="4"
			stroke-linecap="round"
			stroke-dasharray="84.8 28.3"
		/>
	</svg>
</div>
<!-- end of markup -->
