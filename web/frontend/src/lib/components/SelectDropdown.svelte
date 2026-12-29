<script>
	import { SoundManager } from '$lib/controllers/soundManager.js';

	/**
	 * @type {{
	 *   options?: { value: string, label: string, sublabel?: string }[],
	 *   value?: string | null,
	 *   placeholder?: string,
	 *   ariaLabel?: string,
	 *   widthClass?: string,
	 *   onSelect: (value: string) => void,
	 *   footer?: import('svelte').Snippet<[() => void]>,
	 * }}
	 */
	let {
		options = [],
		value = null,
		placeholder = 'Select option',
		ariaLabel = 'Select option',
		widthClass = 'w-full lg:w-64 2xl:w-72',
		onSelect,
		footer,
	} = $props();

	let open = $state(false);
	/** @type {HTMLDivElement | null} */
	let container = $state(null);
	let currentOption = $derived(options.find((opt) => opt.value === value) || null);

	function close() {
		open = false;
	}

	$effect(() => {
		if (!open) return;

		/** @param {PointerEvent} e */
		function onPointerDown(e) {
			if (e.target instanceof Node && !container?.contains(e.target)) {
				open = false;
			}
		}

		/** @param {KeyboardEvent} e */
		function onKeyDown(e) {
			if (e.key === 'Escape') {
				e.preventDefault();
				open = false;
			}
		}

		document.addEventListener('pointerdown', onPointerDown);
		document.addEventListener('keydown', onKeyDown);
		return () => {
			document.removeEventListener('pointerdown', onPointerDown);
			document.removeEventListener('keydown', onKeyDown);
		};
	});
</script>

<!-- markup -->
<div bind:this={container} class="relative {widthClass}">
	<button
		type="button"
		aria-haspopup="listbox"
		aria-expanded={open}
		title={currentOption?.label || placeholder}
		onclick={() => {
			SoundManager.play('button');
			open = !open;
		}}
		class="flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg border border-gray-700 bg-tile-bg px-3.5 py-2 text-sm font-bold text-white transition-colors hover:border-white/40 hover:bg-base"
	>
		<span class="min-w-0 truncate">{currentOption?.label || placeholder}</span>
		<img
			src="/icons/chevron_right.svg"
			alt=""
			class="size-4 shrink-0 opacity-70 transition-transform {open ? '-rotate-90' : 'rotate-90'}"
		/>
	</button>

	{#if open}
		<div
			role="listbox"
			aria-label={ariaLabel}
			class="absolute right-0 z-30 mt-2 flex w-full flex-col rounded-lg border border-gray-700 bg-card-bg p-2 shadow-xl"
		>
			<div class="flex max-h-64 flex-col gap-1 overflow-y-auto">
				{#each options as item (item.value)}
					{const isCurrent = $derived(item.value === value)}
					<button
						type="button"
						role="option"
						aria-selected={isCurrent}
						title={item.label}
						onclick={() => {
							open = false;
							if (!isCurrent) {
								onSelect(item.value);
							}
						}}
						class="flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-sm font-bold transition-colors {isCurrent
							? 'bg-btn-primary text-white'
							: 'text-white/80 hover:bg-base hover:text-white'}"
					>
						<span class="min-w-0 truncate">{item.label}</span>
						{#if item.sublabel}
							<span class="shrink-0 text-xs font-normal text-white/60">{item.sublabel}</span>
						{/if}
					</button>
				{/each}
			</div>

			{#if footer}
				<div class="mt-1 border-t border-white/10 pt-1">
					{@render footer(close)}
				</div>
			{/if}
		</div>
	{/if}
</div>
<!-- end of markup -->
