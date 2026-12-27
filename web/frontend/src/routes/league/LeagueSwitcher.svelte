<script>
	import { SoundManager } from '$lib/controllers/soundManager.js';

	/**
	 * @type {{
	 *   leagues?: import('$lib/types.js').LeagueSummary[],
	 *   currentLeagueId?: string | null,
	 *   onSelect: (leagueId: string) => void
	 * }}
	 */
	let { leagues = [], currentLeagueId = null, onSelect } = $props();

	let open = $state(false);
	/** @type {HTMLDivElement | null} */
	let container = $state(null);
	let currentLeague = $derived(leagues.find((l) => l.league_id === currentLeagueId) || null);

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
<div bind:this={container} class="relative w-full lg:w-64 2xl:w-72">
	<button
		type="button"
		aria-haspopup="listbox"
		aria-expanded={open}
		title={currentLeague?.league_name || 'Select league'}
		onclick={() => {
			SoundManager.play('button');
			open = !open;
		}}
		class="flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg border border-gray-700 bg-tile-bg px-3.5 py-2 text-sm font-bold text-white transition-colors hover:border-white/40 hover:bg-base"
	>
		<span class="min-w-0 truncate">{currentLeague?.league_name || 'Select league'}</span>
		<img
			src="/icons/chevron_right.svg"
			alt=""
			class="size-4 shrink-0 opacity-70 transition-transform {open ? '-rotate-90' : 'rotate-90'}"
		/>
	</button>

	{#if open}
		<div
			role="listbox"
			aria-label="Switch league"
			class="absolute right-0 z-30 mt-2 flex w-full flex-col rounded-lg border border-gray-700 bg-card-bg p-2 shadow-xl"
		>
			<div class="flex max-h-64 flex-col gap-1 overflow-y-auto">
				{#each leagues as item (item.league_id)}
					{const isCurrent = $derived(item.league_id === currentLeagueId)}
					<button
						type="button"
						role="option"
						aria-selected={isCurrent}
						title={item.league_name}
						onclick={() => {
							open = false;
							if (!isCurrent) {
								onSelect(item.league_id);
							}
						}}
						class="flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-sm font-bold transition-colors {isCurrent
							? 'bg-btn-primary text-white'
							: 'text-white/80 hover:bg-base hover:text-white'}"
					>
						<span class="min-w-0 truncate">{item.league_name}</span>
						{#if !item.draft_complete}
							<span class="shrink-0 text-xs font-normal text-white/60">
								{item.locked ? 'Draft' : 'Pre-Draft'}
							</span>
						{/if}
					</button>
				{/each}
			</div>

			<div class="mt-1 border-t border-white/10 pt-1">
				<a
					href="/league/new"
					onclick={() => {
						SoundManager.play('button');
						open = false;
					}}
					class="flex items-center rounded-md px-3 py-2 text-sm font-bold text-highlight transition-colors hover:bg-base"
				>
					New League
				</a>
			</div>
		</div>
	{/if}
</div>
<!-- end of markup -->
