<script>
	import { goto, invalidateAll } from '$app/navigation';
	import HoverImage from '$lib/components/HoverImage.svelte';
	import PlayerStatCard from '$lib/components/PlayerStatCard.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import { apiRequest } from '$lib/controllers/apiClient.js';
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';
	import { fallbackImg, getFlagUrl, getPlayerUrl } from '$lib/utils/misc.js';

	/** @type {{ data: import('./$types').PageData }} */
	let { data } = $props();

	const SORT_MODES = /** @type {const} */ (['name', 'region', 'points']);
	/** @type {Record<'name' | 'region' | 'points', string>} */
	const SORT_LABELS = {
		name: 'Sort: Name',
		region: 'Sort: Region',
		points: 'Sort: Points',
	};

	let sortIdx = $state(0);
	let searchQuery = $state('');
	/** @type {import('$lib/types.js').PlayerRow | null} */
	let selectedPlayer = $state(null);
	/** @type {Record<string, import('$lib/types.js').TimelineEntry[]>} */
	let timelineCache = $state({});
	let detailLoading = $state(false);
	let detailError = $state('');

	$effect(() => {
		sessionStore.activeHelpKey = 'players';
		sessionStore.showRefreshButton = false;
		sessionStore.refreshHandler = null;
	});

	let currentSort = $derived(SORT_MODES[sortIdx]);
	let owners = $derived(data.owners || {});
	let hasLeagueOwners = $derived(Object.keys(owners).length > 0);

	let visiblePlayers = $derived.by(() => {
		const list = [...(data.players || [])];
		list.sort((a, b) => {
			if (currentSort === 'name') {
				return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
			}
			if (currentSort === 'region') {
				return (a.region || '').toLowerCase().localeCompare((b.region || '').toLowerCase());
			}
			return Number(b.cum_points || 0) - Number(a.cum_points || 0);
		});

		const q = searchQuery.trim().toLowerCase();
		if (!q) return list;
		return list.filter((p) => p.name.toLowerCase().includes(q));
	});

	function cycleSort() {
		sortIdx = (sortIdx + 1) % SORT_MODES.length;
		SoundManager.play('button');
	}

	let playerDetailSeq = 0;

	/**
	 * @param {import('$lib/types.js').PlayerRow} player
	 */
	async function openPlayerDetail(player) {
		const seq = ++playerDetailSeq;
		selectedPlayer = player;
		detailError = '';
		const name = player.name;

		if (name in timelineCache) {
			detailLoading = false;
			SoundManager.play('button');
			return;
		}

		detailLoading = true;
		try {
			/** @type {{ timeline?: import('$lib/types.js').TimelineEntry[] }} */
			const res = await apiRequest(`/api/events/player-timeline/${encodeURIComponent(name)}`);
			if (seq !== playerDetailSeq) return;
			timelineCache = {
				...timelineCache,
				[name]: res.timeline || [],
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

	let defaultJoined = $derived(`${2013 + (sessionStore.season || 13)}-03-01T00:00:00+00:00`);
</script>

<!-- markup -->
{#if data.loadError}
	<div class="flex flex-1 flex-col items-center justify-center gap-4 px-4 text-center">
		<p class="max-w-120 text-[16px] text-[#FFD700]">{data.loadError}</p>
		<button
			type="button"
			class="btn-a px-5"
			onclick={() => {
				SoundManager.play('button');
				invalidateAll();
			}}
		>
			Retry
		</button>
	</div>
{:else if !selectedPlayer}
	<div class="flex-1 overflow-y-auto px-4 py-3.75 sm:px-12.5">
		<div class="mx-auto flex max-w-275 flex-col items-center gap-6 sm:gap-12.5">
			<!-- header + controls -->
			<div class="flex w-full flex-col items-center gap-3.75">
				<div
					class="flex w-full flex-col items-center gap-3 md:grid md:grid-cols-3 md:items-start md:gap-5"
				>
					<h1
						class="order-first text-center text-[36px] leading-none font-bold sm:text-[48px] md:order-2 md:text-[64px]"
					>
						Player Pool
					</h1>

					<div class="flex w-full justify-between md:contents">
						<div class="flex justify-start md:order-1">
							<button
								type="button"
								class="btn-a"
								onclick={() => {
									SoundManager.play('loaded');
									goto('/globals');
								}}
							>
								Global Stats
							</button>
						</div>

						<div class="flex justify-end md:order-3">
							<button
								type="button"
								class="btn-a"
								onclick={() => {
									SoundManager.play('loaded');
									goto('/leaderboards');
								}}
							>
								Leaderboards
							</button>
						</div>
					</div>
				</div>

				<div class="flex w-full flex-wrap items-center justify-center gap-2.5">
					<button type="button" class="btn-a w-27.5" onclick={cycleSort}>
						{SORT_LABELS[currentSort]}
					</button>
					<input
						type="text"
						placeholder="Search players..."
						bind:value={searchQuery}
						class="sf-input h-8.5 w-full max-w-62.5"
					/>
				</div>
			</div>

			<!-- 5-column player grid -->
			<div
				class="grid w-full grid-cols-2 justify-items-center gap-3 pb-8 sm:grid-cols-3 sm:gap-x-4.5 sm:gap-y-6 md:grid-cols-5"
			>
				{#each visiblePlayers as player (player.name)}
					<button
						type="button"
						class="flex w-full cursor-pointer flex-col items-center gap-2.5 border-0 bg-transparent p-0 text-white"
						onclick={() => openPlayerDetail(player)}
					>
						<HoverImage
							src={getPlayerUrl(player.name)}
							alt={player.name}
							size={160}
							borderColor="#BBBBBB"
							borderWidth={3}
						/>
						<div class="text-center leading-tight">
							<div class="text-[15px] font-bold sm:text-[20px]">{player.name}</div>
							<div
								class="inline-flex items-center gap-1.5 text-[12px] text-[#BBBBBB] sm:text-[14px]"
							>
								<span>{player.region}</span>
								<img
									src={getFlagUrl(player.region)}
									alt={player.region}
									onerror={fallbackImg('/icons/flags/placeholder.png')}
									class="h-3 w-4.5 object-contain"
								/>
							</div>
							<div class="text-[12px] font-bold text-gain sm:text-[14px]">
								{player.cum_points ?? 0} pts
							</div>
							{#if hasLeagueOwners}
								<div class="text-[11px] text-[#888888] sm:text-[12px]">
									{owners[player.name] ? `Owned: ${owners[player.name]}` : 'Free Agent'}
								</div>
							{/if}
						</div>
					</button>
				{/each}
			</div>
		</div>
	</div>
{:else}
	<!-- detail page -->
	<div class="flex min-h-0 flex-1 flex-col">
		<div class="flex-1 overflow-y-auto px-4 py-3.75 sm:px-12.5">
			<div class="mx-auto flex max-w-250 flex-col gap-6.25 px-0 py-2.5 sm:px-15">
				<div class="flex flex-col items-center gap-2">
					<h1 class="text-center text-[36px] leading-none font-bold sm:text-[64px]">Player Pool</h1>
					<p class="text-center text-[14px] text-[#666666]">
						Point breakdown and event history for {selectedPlayer.name}.
					</p>
				</div>

				{#if detailLoading}
					<div class="flex items-center justify-center py-24">
						<Spinner size={48} />
					</div>
				{:else if detailError}
					<p class="py-16 text-center text-[14px] text-forfeit">{detailError}</p>
				{:else}
					<PlayerStatCard
						name={selectedPlayer.name}
						region={selectedPlayer.region}
						points={selectedPlayer.cum_points ?? 0}
						joinedAt={defaultJoined}
						showTenure={false}
						timeline={timelineCache[selectedPlayer.name] || []}
						showEventList={true}
					/>
				{/if}
			</div>
		</div>

		<div class="flex shrink-0 items-center justify-center py-4">
			<button
				type="button"
				class="btn-e w-25"
				onclick={() => {
					SoundManager.play('error');
					selectedPlayer = null;
				}}
			>
				Back
			</button>
		</div>
	</div>
{/if}
<!-- end of markup -->
