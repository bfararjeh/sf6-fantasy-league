<script>
	import { untrack } from 'svelte';
	import PlayerStatCard from '$lib/components/PlayerStatCard.svelte';
	import { apiRequest } from '$lib/controllers/apiClient.js';
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';
	import { applyRanks, fallbackImg, getPlayerUrl } from '$lib/utils/misc.js';

	/**
	 * @type {{
	 *   league: import('$lib/types.js').LeagueInfo,
	 *   team: import('$lib/types.js').TeamInfo | null,
	 *   standings?: import('$lib/types.js').StandingEntry[]
	 * }}
	 */
	let { league, team, standings = [] } = $props();

	let rankedStandings = $derived.by(() => {
		const sorted = [...(standings || [])].sort((a, b) => b.total_points - a.total_points);
		return applyRanks(sorted);
	});
	let leaderPoints = $derived(rankedStandings[0]?.total_points ?? 0);
	let isPostSeason = $derived(sessionStore.isPostSeason);

	/**
	 * @param {number | null | undefined} rank
	 * @returns {string}
	 */
	function rankColor(rank) {
		if (rank === 1) return 'text-rank-gold';
		if (rank === 2) return 'text-rank-silver';
		if (rank === 3) return 'text-rank-bronze';
		return 'text-white/70';
	}

	let formerExpanded = $state(false);
	/** @type {string | null} */
	let selectedStatKey = $state(null);
	let allTeamPlayers = $derived([...(team?.players || []), ...(team?.inactive_players || [])]);
	let selectedStatPlayer = $derived(
		selectedStatKey
			? allTeamPlayers.find((p) => getStatCacheKey(p) === selectedStatKey) || null
			: null,
	);
	/** @type {Record<string, import('$lib/types.js').TimelineEntry[]>} */
	let statTimelineCache = $state({});
	let statLoading = $state(false);
	let statTimelineSeq = 0;

	/** @param {import('$lib/types.js').TeamPlayerSummary} player */
	function getStatCacheKey(player) {
		return `${player.id}|${player.joined_at}|${player.left_at || ''}`;
	}

	/** @param {import('$lib/types.js').TeamPlayerSummary} player */
	function isSelected(player) {
		return selectedStatPlayer
			? getStatCacheKey(selectedStatPlayer) === getStatCacheKey(player)
			: false;
	}

	/**
	 * @param {import('$lib/types.js').TeamPlayerSummary} player
	 * @param {boolean} [silent]
	 */
	async function openPostDraftStat(player, silent = false) {
		const seq = ++statTimelineSeq;
		selectedStatKey = getStatCacheKey(player);
		const cacheKey = getStatCacheKey(player);
		if (cacheKey in statTimelineCache) {
			statLoading = false;
			if (!silent) SoundManager.play('button');
			return;
		}
		statLoading = true;
		try {
			/** @type {string[]} */
			const queryParts = [];
			if (player.joined_at) queryParts.push(`joined_at=${encodeURIComponent(player.joined_at)}`);
			if (player.left_at) queryParts.push(`left_at=${encodeURIComponent(player.left_at)}`);
			const qs = queryParts.length ? `?${queryParts.join('&')}` : '';
			/** @type {{ timeline?: import('$lib/types.js').TimelineEntry[] }} */
			const res = await apiRequest(
				`/api/events/player-timeline/${encodeURIComponent(player.id)}${qs}`,
			);
			if (seq !== statTimelineSeq) return;
			statTimelineCache = {
				...statTimelineCache,
				[cacheKey]: res.timeline || [],
			};
			if (!silent) SoundManager.play('button');
		} catch (err) {
			if (seq !== statTimelineSeq) return;
			const msg = err instanceof Error ? err.message : String(err);
			sessionStore.setStatus(`Failed to load history: ${msg}`, 2);
		} finally {
			if (seq === statTimelineSeq) {
				statLoading = false;
			}
		}
	}

	/** @type {string | undefined} */
	let prevLid = undefined;
	/** @type {number | null | undefined} */
	let prevTotalPoints = undefined;
	$effect(() => {
		const lid = league.league_id;
		const totalPts = team?.total_points ?? null;
		const firstPlayer = team?.players?.[0] || null;
		const currentSelected = selectedStatPlayer;

		if (prevLid !== undefined && prevLid !== lid) {
			untrack(() => {
				statTimelineSeq++;
				statLoading = false;
				formerExpanded = false;
				selectedStatKey = null;
				statTimelineCache = {};
				if (firstPlayer) {
					openPostDraftStat(firstPlayer, true);
				}
			});
		} else if (prevTotalPoints !== undefined && prevTotalPoints !== totalPts) {
			untrack(() => {
				statTimelineCache = {};
				const target = currentSelected || firstPlayer;
				if (target) {
					openPostDraftStat(target, true);
				}
			});
		} else if (firstPlayer && !currentSelected) {
			untrack(() => {
				openPostDraftStat(firstPlayer, true);
			});
		}
		prevLid = lid;
		prevTotalPoints = totalPts;
	});
</script>

<!-- markup -->
<section class="flex flex-col gap-6 lg:gap-8">
	{#if rankedStandings.length > 0}
		<div class="flex flex-col gap-3 border-b border-white/10 pb-6 lg:pb-8">
			<div class="flex items-center justify-between gap-4">
				<h2 class="text-xl font-bold lg:text-2xl">
					{isPostSeason ? 'Final Standings' : 'Standings'}
				</h2>
				<a
					href="/league/leaderboards/{league.league_id}"
					onclick={() => SoundManager.play('loaded')}
					class="flex items-center gap-1.5 text-xs font-bold text-white/70 transition-colors hover:text-white lg:text-sm"
				>
					<span>{isPostSeason ? 'Final Podium & Leaderboards' : 'Full Leaderboards'}</span>
					<img src="/icons/chevron_right.svg" alt="" class="size-4 opacity-70" />
				</a>
			</div>

			<div class="flex flex-col gap-1.5 rounded-lg bg-tile-bg p-3 lg:p-4">
				{#each rankedStandings as row (row.user_id || row.team_name)}
					{const isMe = $derived(row.user_id === sessionStore.userId)}
					{const diff = $derived(row.total_points - leaderPoints)}
					<div
						class="flex items-center gap-3 rounded-md px-3 py-2.5 lg:gap-4 lg:px-4 {isMe
							? 'bg-base'
							: 'bg-card-bg'}"
					>
						<span
							class="w-8 shrink-0 text-center text-sm font-bold lg:text-lg {rankColor(row.rank)}"
						>
							#{row.rank}
						</span>
						<div class="min-w-0 flex-1">
							<p class="truncate text-sm font-bold lg:text-lg" title={row.team_name}>
								{row.team_name}
								{#if isPostSeason && row.rank === 1}
									<span class="ml-2 text-xs font-bold text-rank-gold lg:text-sm">Champion</span>
								{/if}
							</p>
							<p class="truncate text-xs text-white/60" title={row.user_name}>
								{row.user_name}
							</p>
						</div>
						<span
							class="w-14 shrink-0 text-right text-xs text-white/60 tabular-nums lg:w-16 lg:text-sm"
						>
							{row.rank === 1 ? '-' : diff}
						</span>
						<span
							class="w-16 shrink-0 text-right text-sm font-bold text-gain tabular-nums lg:w-20 lg:text-lg"
						>
							{row.total_points} pts
						</span>
					</div>
				{/each}
			</div>
		</div>
	{/if}

	<div class="flex flex-col gap-4">
		<div class="flex items-center justify-between gap-4">
			<h2 class="text-xl font-bold lg:text-2xl">Roster</h2>

			{#if team?.inactive_players?.length}
				<button
					type="button"
					aria-expanded={formerExpanded}
					onclick={() => {
						formerExpanded = !formerExpanded;
						SoundManager.play('button');
					}}
					class="flex cursor-pointer items-center gap-2 text-xs font-bold text-white/60 transition-colors hover:text-white lg:text-sm"
				>
					<span>Former players ({team.inactive_players.length})</span>
					<img
						src="/icons/chevron_right.svg"
						alt=""
						class="size-3.5 opacity-70 transition-transform {formerExpanded
							? '-rotate-90'
							: 'rotate-90'}"
					/>
				</button>
			{/if}
		</div>

		{#if team?.players?.length}
			<div class="flex flex-wrap justify-center gap-3 lg:grid lg:grid-cols-5 lg:gap-4 2xl:gap-6">
				{#each team.players as player (`${player.id}-${player.joined_at}`)}
					{const selected = $derived(isSelected(player))}
					<button
						type="button"
						aria-pressed={selected}
						onclick={() => openPostDraftStat(player)}
						class="flex w-24 cursor-pointer flex-col items-center gap-2 rounded-lg border-2 p-2 transition-colors sm:w-28 lg:w-auto lg:p-3 {selected
							? 'border-white bg-tile-bg'
							: 'border-transparent bg-card-bg/60 opacity-70 hover:bg-card-bg hover:opacity-100'}"
					>
						<img
							src={getPlayerUrl(player.id)}
							alt={player.id}
							onerror={fallbackImg('/images/uni_placeholder.png')}
							class="aspect-square w-full rounded-md object-cover"
						/>
						<div class="w-full text-center">
							<p class="truncate text-xs font-bold lg:text-sm 2xl:text-lg" title={player.id}>
								{player.id}
							</p>
							<p class="text-xs font-bold text-gain lg:text-sm">{player.points ?? 0} pts</p>
						</div>
					</button>
				{/each}
			</div>
		{:else}
			<p class="py-6 text-center text-sm text-white/50">No players on this roster yet.</p>
		{/if}

		{#if formerExpanded && team?.inactive_players?.length}
			<div class="flex flex-wrap gap-3">
				{#each team.inactive_players as fp (`${fp.id}-${fp.joined_at}-${fp.left_at || ''}`)}
					{const selected = $derived(isSelected(fp))}
					<button
						type="button"
						aria-pressed={selected}
						onclick={() => openPostDraftStat(fp)}
						class="flex w-20 cursor-pointer flex-col items-center gap-1.5 rounded-lg border-2 p-2 transition-colors lg:w-24 {selected
							? 'border-white bg-tile-bg'
							: 'border-transparent bg-card-bg/60 opacity-70 hover:bg-card-bg hover:opacity-100'}"
					>
						<img
							src={getPlayerUrl(fp.id)}
							alt={fp.id}
							onerror={fallbackImg('/images/uni_placeholder.png')}
							class="aspect-square w-full rounded-md object-cover grayscale"
						/>
						<p class="w-full truncate text-center text-xs font-bold" title={fp.id}>{fp.id}</p>
						<p class="text-xs text-white/60">{fp.points ?? 0} pts</p>
					</button>
				{/each}
			</div>
		{/if}

		<div class="rounded-lg bg-tile-bg p-4 lg:p-6">
			{#if !selectedStatPlayer}
				<p class="py-8 text-center text-sm text-white/50">Select a player to view their stats.</p>
			{:else}
				<PlayerStatCard
					name={selectedStatPlayer.id}
					region={selectedStatPlayer.region}
					points={selectedStatPlayer.points ?? 0}
					teamTotalPoints={team?.total_points ?? null}
					joinedAt={selectedStatPlayer.joined_at}
					leftAt={selectedStatPlayer.left_at}
					showTenure={true}
					showPortrait={false}
					loading={statLoading}
					timeline={statTimelineCache[getStatCacheKey(selectedStatPlayer)] || []}
					showEventList={true}
				/>
			{/if}
		</div>
	</div>
</section>
<!-- end of markup -->
