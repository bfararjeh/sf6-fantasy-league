<script>
	import { SoundManager } from '$lib/controllers/soundManager.js';
	import { fallbackImg, formatUtcTimestamp, getFlagUrl, getPlayerUrl } from '$lib/utils/misc.js';

	/**
	 * @type {{
	 *   myTeamPlayers?: import('$lib/types.js').StandingPlayer[],
	 *   poolPlayers?: import('$lib/types.js').PlayerRow[],
	 *   tradesRemaining?: number,
	 *   busy?: boolean,
	 *   feedback?: { text: string, tone: 'ok' | 'err', scope?: string } | null,
	 *   onSubmitTrade: (myPlayerName: string, poolPlayerName: string) => void,
	 * }}
	 */
	let {
		myTeamPlayers = [],
		poolPlayers = [],
		tradesRemaining = 0,
		busy = false,
		feedback = null,
		onSubmitTrade,
	} = $props();

	let search = $state('');
	/** @type {import('$lib/types.js').PlayerRow | null} */
	let selectedPool = $state(null);
	/** @type {import('$lib/types.js').StandingPlayer | null} */
	let selectedMy = $state(null);

	$effect(() => {
		if (selectedPool && !poolPlayers.some((p) => p.name === selectedPool?.name)) {
			selectedPool = null;
		}
	});

	$effect(() => {
		if (selectedMy && !myTeamPlayers.some((p) => p.player_name === selectedMy?.player_name)) {
			selectedMy = null;
		}
	});

	let filteredPool = $derived.by(() => {
		const q = search.trim().toLowerCase();
		const sorted = [...poolPlayers].sort((a, b) =>
			a.name.toLowerCase().localeCompare(b.name.toLowerCase()),
		);
		if (!q) return sorted;
		return sorted.filter(
			(p) => p.name.toLowerCase().includes(q) || (p.region || '').toLowerCase().includes(q),
		);
	});
</script>

<!-- markup -->
<div class="flex flex-col gap-6">
	{#if tradesRemaining === 0}
		<p class="text-xs font-bold text-white/60 lg:text-sm">
			You have used both trades for this window.
		</p>
	{/if}

	<!-- Step 1: Free Agents -->
	<section class="flex flex-col gap-4 rounded-lg bg-tile-bg p-4 lg:p-6">
		<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
			<h2 class="text-lg font-bold lg:text-xl">1. Select a Free Agent</h2>
			<input
				type="text"
				placeholder="Search free agents or region..."
				bind:value={search}
				class="w-full rounded-md border border-white/15 bg-card-bg px-3 py-2 text-sm text-white placeholder:text-white/40 focus:border-white/50 focus:outline-none sm:w-64"
			/>
		</div>

		{#if filteredPool.length === 0}
			<p class="flex h-64 items-center justify-center text-sm text-white/50 lg:h-80">
				No free agents found.
			</p>
		{:else}
			<div
				class="grid h-80 grid-cols-1 content-start gap-2 overflow-y-auto pr-1 sm:grid-cols-2 lg:h-96 lg:grid-cols-3"
			>
				{#each filteredPool as p (p.name)}
					{const isSelected = $derived(selectedPool?.name === p.name)}
					<button
						type="button"
						aria-pressed={isSelected}
						onclick={() => {
							selectedPool = isSelected ? null : p;
							SoundManager.play('button');
						}}
						class="flex cursor-pointer items-center gap-2.5 rounded-md border-2 p-2 text-left transition-colors {isSelected
							? 'border-white bg-base'
							: 'border-transparent bg-card-bg hover:bg-base/60'}"
					>
						<img
							src={getPlayerUrl(p.name)}
							alt={p.name}
							onerror={fallbackImg('/images/uni_placeholder.png')}
							class="size-10 shrink-0 rounded object-cover"
						/>
						<div class="min-w-0 flex-1">
							<p class="truncate text-sm font-bold" title={p.name}>{p.name}</p>
							<div class="flex items-center gap-1.5 text-2xs text-white/60">
								<span class="truncate">{p.region}</span>
								<img
									src={getFlagUrl(p.region)}
									alt={p.region}
									onerror={fallbackImg('/icons/flags/placeholder.png')}
									class="h-2.5 w-3.5 shrink-0 object-contain"
								/>
							</div>
						</div>
						<span class="shrink-0 text-xs font-bold text-gain tabular-nums">
							{p.cum_points ?? 0} pts
						</span>
					</button>
				{/each}
			</div>
		{/if}
	</section>

	<!-- Step 2: Drop from Your Roster -->
	<section class="flex flex-col gap-4 rounded-lg bg-tile-bg p-4 lg:p-6">
		<h2 class="text-lg font-bold lg:text-xl">2. Select a Player to Drop</h2>

		{#if myTeamPlayers.length === 0}
			<p class="py-6 text-center text-sm text-white/50">No players on your roster.</p>
		{:else}
			<div class="flex flex-wrap justify-center gap-3 lg:grid lg:grid-cols-5 lg:gap-4">
				{#each myTeamPlayers as player (player.player_name)}
					{const isSelected = $derived(selectedMy?.player_name === player.player_name)}
					<button
						type="button"
						aria-pressed={isSelected}
						onclick={() => {
							selectedMy = isSelected ? null : player;
							SoundManager.play('button');
						}}
						class="flex w-24 cursor-pointer flex-col items-center gap-2 rounded-md border-2 p-2 text-center transition-colors sm:w-28 lg:w-auto lg:p-3 {isSelected
							? 'border-white bg-base'
							: 'border-transparent bg-card-bg hover:bg-base/60'}"
					>
						<img
							src={getPlayerUrl(player.player_name)}
							alt={player.player_name}
							onerror={fallbackImg('/images/uni_placeholder.png')}
							class="aspect-square w-full rounded object-cover"
						/>
						<div class="w-full">
							<p class="truncate text-xs font-bold lg:text-sm" title={player.player_name}>
								{player.player_name}
							</p>
							<p class="text-xs font-bold text-gain tabular-nums lg:text-sm">
								{player.points ?? 0} pts
							</p>
							<p class="text-2xs text-white/40 lg:text-xs">
								{formatUtcTimestamp(player.joined_at, 'date')}
							</p>
						</div>
					</button>
				{/each}
			</div>
		{/if}
	</section>

	<!-- Confirm Bar -->
	<section class="flex flex-col gap-3 rounded-lg bg-tile-bg p-4 lg:p-5">
		<div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
			<div class="flex flex-wrap items-center gap-4">
				<div class="flex items-center gap-2.5">
					{#if selectedMy}
						<img
							src={getPlayerUrl(selectedMy.player_name)}
							alt={selectedMy.player_name}
							onerror={fallbackImg('/images/uni_placeholder.png')}
							class="size-10 shrink-0 rounded object-cover"
						/>
					{:else}
						<div
							class="size-10 shrink-0 rounded border border-dashed border-white/15 bg-card-bg"
						></div>
					{/if}
					<div>
						<p class="text-2xs font-bold text-white/50">Drop</p>
						<p class="text-sm font-bold {selectedMy ? 'text-forfeit' : 'text-white/40'}">
							{selectedMy?.player_name || 'Select roster player'}
						</p>
					</div>
				</div>

				<img src="/icons/chevron_right.svg" alt="" class="size-4 shrink-0 opacity-40" />

				<div class="flex items-center gap-2.5">
					{#if selectedPool}
						<img
							src={getPlayerUrl(selectedPool.name)}
							alt={selectedPool.name}
							onerror={fallbackImg('/images/uni_placeholder.png')}
							class="size-10 shrink-0 rounded object-cover"
						/>
					{:else}
						<div
							class="size-10 shrink-0 rounded border border-dashed border-white/15 bg-card-bg"
						></div>
					{/if}
					<div>
						<p class="text-2xs font-bold text-white/50">Add</p>
						<p class="text-sm font-bold {selectedPool ? 'text-gain' : 'text-white/40'}">
							{selectedPool?.name || 'Select free agent'}
						</p>
					</div>
				</div>
			</div>

			<button
				type="button"
				class="btn-f shrink-0 px-5"
				disabled={busy || tradesRemaining === 0 || !selectedPool || !selectedMy}
				onclick={() => {
					if (selectedMy && selectedPool) {
						onSubmitTrade(selectedMy.player_name, selectedPool.name);
					}
				}}
			>
				Confirm Trade
			</button>
		</div>

		<p
			aria-live="polite"
			class="flex h-10 items-center justify-center text-center text-xs font-bold lg:text-sm {feedback?.scope ===
			'market'
				? feedback.tone === 'err'
					? 'text-forfeit'
					: 'text-gain'
				: ''}"
		>
			<span class="line-clamp-2" title={feedback?.scope === 'market' ? feedback.text : ''}>
				{feedback?.scope === 'market' ? feedback.text : ''}
			</span>
		</p>
	</section>
</div>
<!-- end of markup -->
