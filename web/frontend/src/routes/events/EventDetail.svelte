<script>
	import { untrack } from 'svelte';
	import LeagueDropdown from '$lib/components/LeagueDropdown.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import { apiRequest } from '$lib/controllers/apiClient.js';
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';
	import {
		applyRanks,
		fallbackImg,
		formatEventTier,
		formatUtcTimestamp,
		getAvatarUrl,
		getPlayerUrl,
		isCapcomCupTier,
	} from '$lib/utils/misc.js';
	import EventStandings from './EventStandings.svelte';

	const SCORE_TABS = /** @type {const} */ (['all', 'me', 'league']);
	/** @type {Record<'all' | 'me' | 'league', string>} */
	const SCORE_TAB_LABELS = { all: 'All', me: 'My Team', league: 'League' };

	/**
	 * @typedef {{
	 *   league_id: string,
	 *   league_name: string,
	 *   scores: import('$lib/types.js').UserEventScoreRow[] | null,
	 *   error?: string,
	 * }} MyTeamLeagueScores
	 *
	 * @typedef {Record<string, {
	 *   all?: import('$lib/types.js').EventStandingRow[],
	 *   me?: MyTeamLeagueScores[],
	 *   league?: Record<string, import('$lib/types.js').LeagueEventScoreEntry[] | null>,
	 * }>} EventDetailCache
	 */

	/**
	 * @type {{
	 *   event: import('$lib/types.js').EventRow,
	 *   leagues?: import('$lib/types.js').LeagueSummary[],
	 *   isArchivedSeason?: boolean,
	 *   detailCache?: EventDetailCache,
	 *   onClose: () => void,
	 * }}
	 */
	let {
		event,
		leagues = [],
		isArchivedSeason = false,
		detailCache = $bindable({}),
		onClose,
	} = $props();

	let draftedLeagues = $derived(leagues.filter((l) => l.draft_complete));
	let selectedLeagueId = $state(/** @type {string | null} */ (null));
	let resolvedLeagueId = $derived.by(() => {
		if (selectedLeagueId && draftedLeagues.some((l) => l.league_id === selectedLeagueId)) {
			return selectedLeagueId;
		}
		if (
			sessionStore.activeLeagueId &&
			draftedLeagues.some((l) => l.league_id === sessionStore.activeLeagueId)
		) {
			return sessionStore.activeLeagueId;
		}
		return draftedLeagues[0]?.league_id ?? null;
	});

	let activeTab = $state(/** @type {'all' | 'me' | 'league'} */ ('all'));
	let tabLoading = $state(false);
	let tabError = $state('');

	let scoreTabSeq = 0;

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

	/**
	 * @param {'all' | 'me' | 'league'} tab
	 * @param {boolean} [silent]
	 * @param {boolean} [force]
	 * @param {string | null} [leagueIdOverride]
	 */
	async function selectScoreTab(tab, silent = false, force = false, leagueIdOverride = null) {
		const eid = String(event.id);
		const lid = tab === 'league' ? leagueIdOverride || resolvedLeagueId : null;
		if (!silent) SoundManager.play('button');
		activeTab = tab;
		tabError = '';

		if (tab === 'league') {
			if (!lid) {
				tabLoading = false;
				return;
			}
			const loaded = detailCache[eid]?.league?.[lid] !== undefined;
			if (!force && loaded) {
				tabLoading = false;
				return;
			}
			const seq = ++scoreTabSeq;
			tabLoading = true;
			try {
				const res = await apiRequest(
					`/api/events/${eid}/league-scores?league_id=${encodeURIComponent(lid)}`,
				);
				if (seq !== scoreTabSeq || String(event.id) !== eid) return;
				detailCache = {
					...detailCache,
					[eid]: {
						...(detailCache[eid] || {}),
						league: { ...(detailCache[eid]?.league || {}), [lid]: res.scores ?? null },
					},
				};
			} catch (err) {
				if (seq !== scoreTabSeq) return;
				tabError = `Failed to load data: ${err instanceof Error ? err.message : String(err)}`;
			} finally {
				if (seq === scoreTabSeq) tabLoading = false;
			}
			return;
		}

		const loaded = detailCache[eid]?.[tab] !== undefined;
		if (!force && loaded) {
			tabLoading = false;
			return;
		}

		if (tab === 'me' && draftedLeagues.length === 0) {
			detailCache = { ...detailCache, [eid]: { ...(detailCache[eid] || {}), me: [] } };
			tabLoading = false;
			return;
		}

		const seq = ++scoreTabSeq;
		tabLoading = true;
		try {
			/** @type {unknown} */
			let result = null;
			if (tab === 'all') {
				const res = await apiRequest(`/api/events/${eid}/standings`);
				result = res.standings || [];
			} else {
				result = await Promise.all(
					draftedLeagues.map(async (lg) => {
						try {
							const res = await apiRequest(
								`/api/events/${eid}/user-scores?league_id=${encodeURIComponent(lg.league_id)}`,
							);
							return {
								league_id: lg.league_id,
								league_name: lg.league_name,
								scores: res.scores ?? null,
							};
						} catch (err) {
							return {
								league_id: lg.league_id,
								league_name: lg.league_name,
								scores: null,
								error: err instanceof Error ? err.message : String(err),
							};
						}
					}),
				);
			}
			if (seq !== scoreTabSeq || String(event.id) !== eid) return;
			detailCache = {
				...detailCache,
				[eid]: { ...(detailCache[eid] || {}), [tab]: /** @type {never} */ (result) },
			};
		} catch (err) {
			if (seq !== scoreTabSeq) return;
			tabError = `Failed to load data: ${err instanceof Error ? err.message : String(err)}`;
		} finally {
			if (seq === scoreTabSeq) tabLoading = false;
		}
	}

	/** @type {string | undefined} */
	let prevEventKey = undefined;
	$effect(() => {
		const key = `${event.id}:${event.complete}`;
		if (prevEventKey !== key) {
			prevEventKey = key;
			untrack(() => {
				if (event.complete) {
					selectScoreTab('all', true, false);
				} else {
					tabLoading = false;
					tabError = '';
				}
			});
		}
	});

	let leaguesKey = $derived(draftedLeagues.map((l) => `${l.league_id}:${l.league_name}`).join('|'));
	/** @type {string | undefined} */
	let lastLeaguesKey = undefined;
	$effect(() => {
		const key = leaguesKey;
		if (lastLeaguesKey !== undefined && lastLeaguesKey !== key) {
			untrack(() => {
				/** @type {typeof detailCache} */
				const next = {};
				for (const [eid, entry] of Object.entries(detailCache)) {
					if (entry.all !== undefined) next[eid] = { all: entry.all };
				}
				detailCache = next;
				if (event.complete && (activeTab === 'me' || activeTab === 'league')) {
					selectScoreTab(activeTab, true, true);
				}
			});
		}
		lastLeaguesKey = key;
	});

	$effect(() => {
		if ((!sessionStore.userId || isArchivedSeason) && activeTab !== 'all') {
			activeTab = 'all';
		}
	});

	let allStandingsData = $derived(
		activeTab === 'all' ? detailCache[String(event.id)]?.all : undefined,
	);
	let myScoresData = $derived(activeTab === 'me' ? detailCache[String(event.id)]?.me : undefined);
	let leagueScoresData = $derived(
		activeTab === 'league' && resolvedLeagueId
			? detailCache[String(event.id)]?.league?.[resolvedLeagueId]
			: undefined,
	);
</script>

<svelte:window
	onkeydown={(e) => {
		if (e.key === 'Escape' && !e.defaultPrevented) {
			SoundManager.play('button');
			onClose();
		}
	}}
/>

<!-- markup -->
<header
	class="flex flex-col gap-4 border-b border-white/10 pb-6 lg:flex-row lg:items-center lg:justify-between lg:pb-8"
>
	<div class="flex min-w-0 items-center gap-4">
		<img
			src={event.image_url}
			alt={event.name}
			onerror={fallbackImg('/images/event_placeholder.png')}
			class="size-14 shrink-0 rounded-md bg-tile-bg object-contain p-1.5 lg:size-20"
		/>
		<div class="min-w-0">
			<h1 class="text-2xl font-bold wrap-break-word lg:text-4xl 2xl:text-5xl">
				{event.name || 'Event'}
			</h1>
			<p class="mt-1 text-xs text-white/60 lg:text-sm">
				{formatUtcTimestamp(event.start_weekend, 'monthDayYear')} -
				{formatUtcTimestamp(event.end_date, 'monthDayYear')} -
				<span class={isCapcomCupTier(event.tier) ? 'font-bold text-rank-gold' : ''}>
					{formatEventTier(event.tier)}
				</span>
			</p>
		</div>
	</div>

	<button
		type="button"
		onclick={() => {
			SoundManager.play('button');
			onClose();
		}}
		class="flex w-fit shrink-0 cursor-pointer items-center gap-1.5 text-xs font-bold text-white/70 transition-colors hover:text-white lg:text-sm"
	>
		<img src="/icons/chevron_right.svg" alt="" class="size-4 rotate-180 opacity-70" />
		<span>Back to Events</span>
	</button>
</header>

{#if !event.complete}
	<section class="rounded-lg bg-tile-bg px-6 py-14 text-center text-sm text-white/60">
		Results will appear here once scores are finalized.
	</section>
{:else}
	{#if sessionStore.userId && !isArchivedSeason}
		<div class="flex flex-wrap items-center justify-between gap-3">
			<div class="flex w-fit rounded-md bg-tile-bg p-1">
				{#each SCORE_TABS as tab (tab)}
					<button
						type="button"
						aria-pressed={activeTab === tab}
						onclick={() => selectScoreTab(tab)}
						class="cursor-pointer rounded px-4 py-1.5 text-xs font-bold transition-colors lg:text-sm {activeTab ===
						tab
							? 'bg-btn-primary text-white'
							: 'text-white/60 hover:text-white'}"
					>
						{tab === 'me'
							? draftedLeagues.length > 1
								? 'My Teams'
								: 'My Team'
							: SCORE_TAB_LABELS[tab]}
					</button>
				{/each}
			</div>

			{#if activeTab === 'league' && draftedLeagues.length > 1}
				<LeagueDropdown
					leagues={draftedLeagues}
					currentLeagueId={resolvedLeagueId}
					onSelect={(id) => {
						selectedLeagueId = id;
						selectScoreTab('league', false, false, id);
					}}
				/>
			{/if}
		</div>
	{/if}

	{#if tabLoading}
		<section class="flex h-64 items-center justify-center rounded-lg bg-tile-bg">
			<Spinner size={40} />
		</section>
	{:else if tabError}
		<section class="flex flex-col items-center gap-4 rounded-lg bg-tile-bg px-6 py-12 text-center">
			<p class="text-sm text-forfeit">{tabError}</p>
			<button
				type="button"
				class="btn-a px-5"
				onclick={() => selectScoreTab(activeTab, false, true)}
			>
				Retry
			</button>
		</section>
	{:else if activeTab === 'all'}
		<EventStandings standings={allStandingsData || []} />
	{:else if activeTab === 'me'}
		{#if leagues.length === 0}
			<section class="rounded-lg bg-tile-bg px-6 py-14 text-center text-sm text-white/50">
				You are not in a league yet.
			</section>
		{:else if draftedLeagues.length === 0}
			<section class="rounded-lg bg-tile-bg px-6 py-14 text-center text-sm text-white/50">
				No leagues have finished drafting yet.
			</section>
		{:else if !myScoresData || myScoresData.length === 0}
			<section class="rounded-lg bg-tile-bg px-6 py-14 text-center text-sm text-white/50">
				No active team found for this event.
			</section>
		{:else}
			<div class="flex flex-col gap-4 lg:gap-6">
				{#each myScoresData as entry (entry.league_id)}
					{const scores = $derived(entry.scores || [])}
					{const totalPts = $derived(scores.reduce((s, p) => s + (p.points || 0), 0))}
					<section class="flex flex-col gap-4 rounded-lg bg-tile-bg p-4 lg:p-6">
						<div class="flex items-center justify-between gap-3 border-b border-white/10 pb-3">
							<h2 class="truncate text-lg font-bold lg:text-xl" title={entry.league_name}>
								{entry.league_name}
							</h2>
							{#if scores.length > 0}
								<span class="shrink-0 text-lg font-bold text-gain tabular-nums lg:text-xl">
									+{totalPts} pts
								</span>
							{/if}
						</div>

						{#if entry.error}
							<p class="py-4 text-center text-sm text-forfeit">{entry.error}</p>
						{:else if scores.length === 0}
							<p class="py-4 text-center text-sm text-white/50">
								No active team found for this event.
							</p>
						{:else}
							<div class="flex flex-wrap justify-center gap-3 lg:grid lg:grid-cols-5 lg:gap-4">
								{#each scores as p (p.player)}
									{const inactive = $derived(p.rank === null || p.points === 0)}
									<div
										class="flex w-24 flex-col items-center gap-2 rounded-md bg-card-bg p-2.5 text-center sm:w-28 lg:w-auto lg:p-3"
									>
										<img
											src={getPlayerUrl(p.player)}
											alt={p.player}
											onerror={fallbackImg('/images/uni_placeholder.png')}
											class="aspect-square w-full rounded object-cover {inactive
												? 'opacity-45 grayscale'
												: ''}"
										/>
										<div class="w-full">
											<p class="truncate text-xs font-bold lg:text-sm" title={p.player}>
												{p.player}
											</p>
											{#if inactive}
												<p class="text-xs text-white/40 lg:text-sm">-</p>
											{:else}
												<p class="text-xs font-bold text-gain tabular-nums lg:text-sm">
													+{p.points} pts
												</p>
												<p class="text-2xs text-white/50 tabular-nums lg:text-xs">#{p.rank}</p>
											{/if}
										</div>
									</div>
								{/each}
							</div>
						{/if}
					</section>
				{/each}
			</div>
		{/if}
	{:else if activeTab === 'league'}
		{#if leagues.length === 0}
			<section class="rounded-lg bg-tile-bg px-6 py-14 text-center text-sm text-white/50">
				You are not in a league yet.
			</section>
		{:else if draftedLeagues.length === 0}
			<section class="rounded-lg bg-tile-bg px-6 py-14 text-center text-sm text-white/50">
				No leagues have finished drafting yet.
			</section>
		{:else if !leagueScoresData || leagueScoresData.length === 0}
			<section class="rounded-lg bg-tile-bg px-6 py-14 text-center text-sm text-white/50">
				No active teams found for this event.
			</section>
		{:else}
			{const rankedMembers = $derived(
				applyRanks(
					leagueScoresData
						.map((entry) => ({
							user_id: entry.user_id,
							memberName: entry.manager_name,
							players: entry.players,
							total_points: Object.values(entry.players).reduce((s, x) => s + x.points, 0),
						}))
						.sort((a, b) => b.total_points - a.total_points),
				),
			)}
			<div class="flex flex-col gap-4 lg:gap-6">
				{#each rankedMembers as entry (entry.user_id)}
					<section class="flex flex-col gap-4 rounded-lg bg-tile-bg p-4 lg:p-6">
						<div class="flex items-center justify-between gap-3 border-b border-white/10 pb-3">
							<div class="flex min-w-0 items-center gap-3">
								<span
									class="w-8 shrink-0 text-center text-lg font-bold tabular-nums lg:text-xl {rankColor(
										entry.rank,
									)}"
								>
									#{entry.rank}
								</span>
								<img
									src={getAvatarUrl(
										entry.user_id,
										entry.user_id === sessionStore.userId ? sessionStore.avatarVersion : 0,
									)}
									alt={entry.memberName}
									onerror={fallbackImg('/images/uni_placeholder.png')}
									class="size-10 shrink-0 rounded-md object-cover lg:size-12"
								/>
								<h3 class="truncate text-lg font-bold lg:text-xl" title={entry.memberName}>
									{entry.memberName}
								</h3>
							</div>
							<span class="shrink-0 text-lg font-bold text-gain tabular-nums lg:text-xl">
								+{entry.total_points} pts
							</span>
						</div>

						<div class="flex flex-wrap justify-center gap-3 lg:grid lg:grid-cols-5 lg:gap-4">
							{#each Object.entries(entry.players) as [playerName, info] (playerName)}
								{const inactive = $derived(info.rank === null || info.points === 0)}
								<div
									class="flex w-24 flex-col items-center gap-2 rounded-md bg-card-bg p-2.5 text-center sm:w-28 lg:w-auto lg:p-3"
								>
									<img
										src={getPlayerUrl(playerName)}
										alt={playerName}
										onerror={fallbackImg('/images/uni_placeholder.png')}
										class="aspect-square w-full rounded object-cover {inactive
											? 'opacity-45 grayscale'
											: ''}"
									/>
									<div class="w-full">
										<p class="truncate text-xs font-bold lg:text-sm" title={playerName}>
											{playerName}
										</p>
										{#if inactive}
											<p class="text-xs text-white/40 lg:text-sm">-</p>
										{:else}
											<p class="text-xs font-bold text-gain tabular-nums lg:text-sm">
												+{info.points} pts
											</p>
											<p class="text-2xs text-white/50 tabular-nums lg:text-xs">#{info.rank}</p>
										{/if}
									</div>
								</div>
							{/each}
						</div>
					</section>
				{/each}
			</div>
		{/if}
	{/if}
{/if}
<!-- end of markup -->
