<script>
	import { fallbackImg } from '$lib/utils/misc.js';

	/**
	 * @type {{
	 *   src?: string | null,
	 *   alt?: string,
	 *   size?: number,
	 *   hoverScale?: number,
	 *   borderColor?: string | null,
	 *   borderWidth?: number,
	 *   inactive?: boolean,
	 *   tooltip?: string,
	 *   fallback?: string,
	 *   onclick?: ((e: MouseEvent | KeyboardEvent) => void) | null,
	 * }}
	 */
	let {
		src = null,
		alt = '',
		size = 150,
		hoverScale = 1.05,
		borderColor = null,
		borderWidth = 0,
		inactive = false,
		tooltip = '',
		fallback = '/images/uni_placeholder.png',
		onclick = null,
	} = $props();

	let currentSrc = $derived(src || fallback);
	let hovered = $state(false);
</script>

<!-- markup -->
<div
	class="relative inline-flex shrink-0 items-center justify-center select-none"
	style="width: min({size}px, 100%); max-width: {size}px; aspect-ratio: 1 / 1;"
	role={onclick ? 'button' : undefined}
	tabindex={onclick ? 0 : undefined}
	{onclick}
	onkeydown={(e) => {
		if (onclick && (e.key === 'Enter' || e.key === ' ')) {
			e.preventDefault();
			onclick(e);
		}
	}}
	onmouseenter={() => (hovered = true)}
	onmouseleave={() => (hovered = false)}
>
	<div
		class="flex h-full w-full items-center justify-center overflow-hidden"
		style={borderColor && borderWidth ? `border: ${borderWidth}px solid ${borderColor};` : ''}
	>
		<img
			src={currentSrc}
			{alt}
			loading="lazy"
			decoding="async"
			onerror={fallbackImg(fallback)}
			class="h-full w-full object-cover transition-transform duration-150 ease-out"
			style="transform: scale({hovered ? hoverScale : 1}); {inactive
				? 'filter: grayscale(100%);'
				: ''}"
		/>
	</div>

	{#if tooltip && hovered}
		<div
			class="pointer-events-none absolute top-full left-1/2 z-40 mt-1.5 -translate-x-1/2 rounded-[6px] border border-white bg-[#0b1136] px-2.5 py-1 text-[16px] font-bold whitespace-nowrap text-white shadow-lg"
		>
			{tooltip}
		</div>
	{/if}
</div>
<!-- end of markup -->
