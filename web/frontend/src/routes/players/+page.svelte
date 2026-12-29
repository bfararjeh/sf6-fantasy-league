<script>
	import { untrack } from 'svelte';
	import { goto, invalidateAll } from '$app/navigation';
	import PlayerStatCard from '$lib/components/PlayerStatCard.svelte';
	import SeasonDropdown from '$lib/components/SeasonDropdown.svelte';
	import { apiRequest } from '$lib/controllers/apiClient.js';
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';
	import { fallbackImg, getFlagUrl, getPlayerUrl } from '$lib/utils/misc.js';

	/** @type {{ data: import('./$types').PageData }} */
	let { data } = $props();

	const SORT_MODES = /** @type {const} */ (['name', 'region', 'points']);
	/** @type {Record<'name' | 'region' | 'points', string>} */
	const SORT_LABELS = {
		name: 'Name',
		region: 'Region',
		points: 'Points',
	};

	let sortMode = $state(/** @type {'name' | 'region' | 'points'} */ ('name'));
	let qualifiedOnly = $state(false);
	let searchQuery = $state('');
	/** @type {import('$lib/types.js').PlayerRow | null} */
	let selectedPlayer = $state(null);
	/** @type {Record<string, import('$lib/types.js').TimelineEntry[]>} */
	let timelineCache = $state({});
	let detailLoading = $state(false);
	let detailError = $state('');

	let owners = $derived(data.owners || {});
	let hasLeagueOwners = $derived(Object.keys(owners).length > 0);
	let selectedSeason = $derived(data.selectedSeason || sessionStore.season);
	let availableSeasons = $derived(
		data.availableSeasons?.length ? data.availableSeasons : sessionStore.availableSeasons,
	);
	let isArchivedSeason = $derived(selectedSeason !== sessionStore.season);

	/** @param {number} season */
	async function switchSeason(season) {
		if (season === selectedSeason) return;
		SoundManager.play('loaded');
		selectedPlayer = null;
		timelineCache = {};
		qualifiedOnly = false;
		const target = season === sessionStore.season ? '/players' : `/players?season=${season}`;
		await goto(target, { invalidateAll: true });
	}

	/** @type {number | undefined} */
	let prevSeason = undefined;
	$effect(() => {
		const s = selectedSeason;
		if (prevSeason !== undefined && prevSeason !== s) {
			untrack(() => {
				selectedPlayer = null;
				timelineCache = {};
				qualifiedOnly = false;
			});
		}
		prevSeason = s;
	});

	let visiblePlayers = $derived.by(() => {
		const list = [...(data.players || [])];
		list.sort((a, b) => {
			if (sortMode === 'region') {
				const cmp = (a.region || '').toLowerCase().localeCompare((b.region || '').toLowerCase());
				if (cmp !== 0) return cmp;
			} else if (sortMode === 'points') {
				const diff = Number(b.cum_points || 0) - Number(a.cum_points || 0);
				if (diff !== 0) return diff;
			}
			return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
		});

		const q = searchQuery.trim().toLowerCase();
		if (!q && !qualifiedOnly) return list;
		return list.filter(
			(p) =>
				(!qualifiedOnly || p.qualified) &&
				(!q || p.name.toLowerCase().includes(q) || (p.region || '').toLowerCase().includes(q)),
		);
	});

	let playerDetailSeq = 0;

	/**
	 * @param {import('$lib/types.js').PlayerRow} player
	 */
	async function openPlayerDetail(player) {
		const seq = ++playerDetailSeq;
		const seasonForDetail = selectedSeason;
		selectedPlayer = player;
		detailError = '';
		const name = player.name;
		const cacheKey = `${seasonForDetail}:${name}`;

		if (cacheKey in timelineCache) {
			detailLoading = false;
			SoundManager.play('button');
			return;
		}

		detailLoading = true;
		try {
			/** @type {{ timeline?: import('$lib/types.js').TimelineEntry[] }} */
			const res = await apiRequest(
				`/api/events/player-timeline/${encodeURIComponent(name)}?season=${seasonForDetail}`,
			);
			if (seq !== playerDetailSeq) return;
			timelineCache = {
				...timelineCache,
				[cacheKey]: res.timeline || [],
			};
			SoundManager.play('button');
		} catch (err) {
			if (seq !== playerDetailSeq) return;
			const msg = err instanceof Error ? err.message : String(err);
			detailError = `Failed to load history: ${msg}`;
		} finally {
			if (seq === playerDetailSeq) {
				detailLoading = false;
			}
		}
	}

	let selectedTimeline = $derived.by(() => {
		const p = selectedPlayer;
		return p ? timelineCache[`${selectedSeason}:${p.name}`] || [] : [];
	});

	let selectedRanks = $derived.by(() => {
		if (!selectedPlayer) {
			return { overallRank: null, totalPlayers: null, regionRank: null, regionTotal: null };
		}
		const all = data.players || [];
		const pts = Number(selectedPlayer.cum_points || 0);
		const sameRegion = all.filter((p) => (p.region || '') === (selectedPlayer?.region || ''));
		return {
			overallRank: 1 + all.filter((p) => Number(p.cum_points || 0) > pts).length,
			totalPlayers: all.length,
			regionRank: 1 + sameRegion.filter((p) => Number(p.cum_points || 0) > pts).length,
			regionTotal: sameRegion.length,
		};
	});

	let defaultJoined = $derived(
		selectedTimeline[0]?.event_date || `${2013 + selectedSeason}-03-01T00:00:00+00:00`,
	);
</script>

<svelte:window
	onkeydown={(e) => {
		if (e.key === 'Escape' && selectedPlayer) {
			SoundManager.play('button');
			selectedPlayer = null;
		}
	}}
/>

<!-- markup -->
<div class="mb-10 flex flex-col gap-6 p-4 lg:gap-8 lg:p-6">
	<header
		class="flex flex-col gap-4 border-b border-white/10 pb-6 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between lg:pb-8"
	>
		<h1 class="min-w-0 text-2xl font-bold wrap-break-word lg:text-4xl 2xl:text-5xl">Player Pool</h1>

		{#if selectedPlayer}
			<button
				type="button"
				onclick={() => {
					SoundManager.play('button');
					selectedPlayer = null;
				}}
				class="flex w-fit cursor-pointer items-center gap-1.5 text-xs font-bold text-white/70 transition-colors hover:text-white lg:text-sm"
			>
				<img src="/icons/chevron_right.svg" alt="" class="size-4 rotate-180 opacity-70" />
				<span>Back to Players</span>
			</button>
		{:else if !data.loadError}
			<div class="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
				{#if availableSeasons.length > 0}
					<SeasonDropdown
						seasons={availableSeasons}
						{selectedSeason}
						currentSeason={sessionStore.season}
						onSelect={switchSeason}
					/>
				{/if}

				<input
					type="text"
					placeholder="Search players or region..."
					bind:value={searchQuery}
					class="w-full rounded-md border border-white/15 bg-card-bg px-3 py-2 text-sm text-white placeholder:text-white/40 focus:border-white/50 focus:outline-none sm:w-60 lg:w-64"
				/>

				<div class="flex flex-wrap items-center gap-2">
					<div class="flex w-fit shrink-0 rounded-md bg-card-bg p-1">
						{#each SORT_MODES as mode (mode)}
							<button
								type="button"
								aria-pressed={sortMode === mode}
								onclick={() => {
									sortMode = mode;
									SoundManager.play('button');
								}}
								class="cursor-pointer rounded px-3 py-1 text-xs font-bold transition-colors lg:text-sm {sortMode ===
								mode
									? 'bg-btn-primary text-white'
									: 'text-white/60 hover:text-white'}"
							>
								{SORT_LABELS[mode]}
							</button>
						{/each}
					</div>

					{#if !isArchivedSeason}
						<button
							type="button"
							aria-pressed={qualifiedOnly}
							onclick={() => {
								qualifiedOnly = !qualifiedOnly;
								SoundManager.play('button');
							}}
							class="cursor-pointer rounded-md px-3 py-2 text-xs font-bold transition-colors lg:text-sm {qualifiedOnly
								? 'bg-btn-primary text-white'
								: 'bg-card-bg text-white/60 hover:text-white'}"
						>
							Qualified
						</button>
					{/if}
				</div>
			</div>
		{/if}
	</header>

	{#if data.loadError}
		<section class="flex flex-col items-center gap-4 rounded-lg bg-tile-bg px-6 py-12 text-center">
			<p class="text-sm text-forfeit lg:text-lg">{data.loadError}</p>
			<button
				type="button"
				class="btn-a px-6"
				onclick={() => {
					SoundManager.play('button');
					invalidateAll();
				}}
			>
				Retry
			</button>
		</section>
	{:else if selectedPlayer}
		<section class="rounded-lg bg-tile-bg p-4 lg:p-6">
			{#if detailError}
				<div class="flex flex-col items-center gap-4 py-12 text-center">
					<p class="text-sm text-forfeit">{detailError}</p>
					<button
						type="button"
						class="btn-a px-5"
						onclick={() => selectedPlayer && openPlayerDetail(selectedPlayer)}
					>
						Retry
					</button>
				</div>
			{:else}
				<PlayerStatCard
					name={selectedPlayer.name}
					region={selectedPlayer.region}
					points={selectedPlayer.cum_points ?? 0}
					overallRank={selectedRanks.overallRank}
					totalPlayers={selectedRanks.totalPlayers}
					regionRank={selectedRanks.regionRank}
					regionTotal={selectedRanks.regionTotal}
					joinedAt={defaultJoined}
					showTenure={false}
					showPortrait={true}
					loading={detailLoading}
					timeline={selectedTimeline}
					showEventList={true}
					eventSeason={isArchivedSeason ? selectedSeason : null}
				/>
			{/if}
		</section>
	{:else if visiblePlayers.length === 0}
		<section class="rounded-lg bg-tile-bg px-6 py-14 text-center text-sm text-white/50">
			No players found.
		</section>
	{:else}
		<div
			class="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 lg:gap-4 2xl:grid-cols-6"
		>
			{#each visiblePlayers as player (player.name)}
				<button
					type="button"
					onclick={() => openPlayerDetail(player)}
					class="flex min-w-0 cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-transparent bg-tile-bg p-2.5 text-center transition-colors hover:border-white/30 hover:bg-base lg:p-3"
				>
					<img
						src={getPlayerUrl(player.name)}
						alt={player.name}
						onerror={fallbackImg('/images/uni_placeholder.png')}
						class="aspect-square w-full rounded-md object-cover"
					/>
					<div class="flex w-full flex-col items-center gap-0.5">
						<p class="w-full truncate text-xs font-bold lg:text-sm 2xl:text-lg" title={player.name}>
							{player.name}
						</p>
						<div
							class="flex max-w-full items-center justify-center gap-1.5 text-2xs text-white/60 lg:text-xs"
						>
							<span class="truncate">{player.region}</span>
							<img
								src={getFlagUrl(player.region)}
								alt={player.region}
								onerror={fallbackImg('/icons/flags/placeholder.png')}
								class="h-3 w-4 shrink-0 object-contain"
							/>
						</div>
						<p class="text-xs font-bold text-gain tabular-nums lg:text-sm">
							{player.cum_points ?? 0} pts
						</p>
						{#if hasLeagueOwners}
							<p
								class="w-full truncate text-2xs lg:text-xs {owners[player.name]
									? 'text-white/45'
									: 'text-white/75'}"
								title={owners[player.name] ? `Owned: ${owners[player.name]}` : 'Free Agent'}
							>
								{owners[player.name] ? `Owned: ${owners[player.name]}` : 'Free Agent'}
							</p>
						{/if}
					</div>
				</button>
			{/each}
		</div>
	{/if}
</div>
<!-- end of markup -->
