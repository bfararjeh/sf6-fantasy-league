<script>
// @ts-nocheck
	let {
		src,
		alt = "",
		size = 150,
		hoverScale = 1.05,
		borderColor = null,
		borderWidth = 0,
		inactive = false,
		tooltip = "",
		fallback = "/images/uni_placeholder.png",
		onclick = null,
	} = $props();

	let currentSrc = $derived(src || fallback);
	let hovered = $state(false);
</script>

<!-- markup -->
<div
	class="relative inline-flex items-center justify-center shrink-0 select-none"
	style="width: min({size}px, 100%); max-width: {size}px; aspect-ratio: 1 / 1;"
	role={onclick ? "button" : undefined}
	tabindex={onclick ? 0 : undefined}
	onclick={onclick}
	onkeydown={(e) => {
		if (onclick && (e.key === "Enter" || e.key === " ")) {
			e.preventDefault();
			onclick(e);
		}
	}}
	onmouseenter={() => (hovered = true)}
	onmouseleave={() => (hovered = false)}
>
	<div
		class="w-full h-full overflow-hidden flex items-center justify-center"
		style={borderColor && borderWidth
			? `border: ${borderWidth}px solid ${borderColor};`
			: ""}
	>
		<img
			src={currentSrc}
			{alt}
			loading="lazy"
			decoding="async"
			onerror={(e) => {
				if (e.currentTarget.src !== window.location.origin + fallback) {
					e.currentTarget.src = fallback;
				}
			}}
			class="w-full h-full object-cover transition-transform duration-150 ease-out"
			style="transform: scale({hovered ? hoverScale : 1}); {inactive ? 'filter: grayscale(100%);' : ''}"
		/>
	</div>

	{#if tooltip && hovered}
		<div
			class="pointer-events-none absolute left-1/2 -translate-x-1/2 top-full mt-1.5 z-40 whitespace-nowrap bg-[#0b1136] text-white border border-white rounded-[6px] px-2.5 py-1 text-[16px] font-bold shadow-lg"
		>
			{tooltip}
		</div>
	{/if}
</div>
<!-- end of markup -->
