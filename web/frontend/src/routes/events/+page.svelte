<script>
	import { untrack } from 'svelte';
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import EmptyLogo from '$lib/components/EmptyLogo.svelte';
	import HoverImage from '$lib/components/HoverImage.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import { apiRequest } from '$lib/controllers/apiClient.js';
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';
	import {
		applyRanks,
		fallbackImg,
		formatRankText,
		formatUtcTimestamp,
		getPlayerUrl,
		toRoman,
	} from '$lib/utils/misc.js';

	/** @type {{ data: import('./$types').PageData }} */
	let { data } = $props();

	const MONTH_NAMES = [
		'Mar',
		'Apr',
		'May',
		'Jun',
		'Jul',
		'Aug',
		'Sep',
		'Oct',
		'Nov',
		'Dec',
		'Jan',
		'Feb',
		'Mar',
	];
	/** @type {Record<number, string>} */
	const RANK_GLOW = { 1: '#FFD700', 2: '#C0C0C0', 3: '#CD7F32' };

	let events = $derived(data.events || []);

	let nextUpIndex = $derived.by(() => {
		if (!events.length) return 0;
		const now = Date.now();
		const liveIdx = events.findIndex(
			(e) => new Date(e.start_weekend).getTime() <= now && new Date(e.end_date).getTime() >= now,
		);
		if (liveIdx !== -1) return liveIdx;
		const futureIdx = events.findIndex((e) => new Date(e.start_weekend).getTime() > now);
		return futureIdx !== -1 ? futureIdx : events.length - 1;
	});

	let currentEventIdx = $state(0);
	let initializedIdx = false;
	$effect(() => {
		if (!initializedIdx && events.length > 0) {
			const rawEventId = page.url.searchParams.get('event_id');
			const matchedIdx = rawEventId ? events.findIndex((e) => String(e.id) === rawEventId) : -1;
			if (matchedIdx !== -1) {
				currentEventIdx = matchedIdx;
				if (events[matchedIdx].complete) {
					detailEvent = events[matchedIdx];
					selectScoreTab('all', true);
				}
			} else {
				currentEventIdx = nextUpIndex;
			}
			initializedIdx = true;
		}
	});

	let searchQuery = $state('');
	/** @type {number[] | null} */
	let searchChips = $state(null); // null = hidden, [] = no match, [idx...] = matches

	// carousel slide animation state
	let slideOffset = $state(0);
	let slideTransition = $state(true);
	let animating = $state(false);

	// detail view state
	let detailEvent = $state(/** @type {import('$lib/types.js').EventRow | null} */ (null));
	let activeTab = $state(/** @type {'all' | 'me' | 'league' | null} */ (null));
	/**
	 * @typedef {Object} DetailCacheEntry
	 * @property {import('$lib/types.js').EventStandingRow[]} [all]
	 * @property {import('$lib/types.js').UserEventScoreRow[] | null} [me]
	 * @property {import('$lib/types.js').LeagueEventScoreEntry[] | null} [league]
	 */
	/** @type {Record<number, DetailCacheEntry>} */
	let detailCache = $state({});
	let tabLoading = $state(false);
	let tabError = $state('');

	/** @type {Record<string, boolean>} */
	const preloadedEventUrls = {};

	$effect(() => {
		if (typeof Image === 'undefined') return;
		for (const ev of events) {
			const url = ev.image_url;
			if (url && !url.startsWith('/images/') && !preloadedEventUrls[url]) {
				preloadedEventUrls[url] = true;
				const img = new Image();
				img.src = url;
			}
		}
	});

	/** @type {string | null | undefined} */
	let lastEventLeagueId = undefined;
	let scoreTabSeq = 0;

	$effect(() => {
		const lid = sessionStore.activeLeagueId;
		if (lastEventLeagueId !== undefined && lastEventLeagueId !== lid) {
			untrack(() => {
				detailCache = {};
				if (detailEvent && (activeTab === 'me' || activeTab === 'league')) {
					const curTab = activeTab;
					activeTab = null;
					selectScoreTab(curTab);
				}
			});
		}
		lastEventLeagueId = lid;
	});

	let currentEvent = $derived(events[currentEventIdx] || null);

	let statusBadge = $derived.by(() => {
		if (!currentEvent) return { text: '', color: '#339FF8' };
		const now = Date.now();
		const start = new Date(currentEvent.start_weekend).getTime();
		const end = new Date(currentEvent.end_date).getTime();
		if (start <= now && now <= end) return { text: 'Live!', color: '#B0131E' };
		if (end < now && !currentEvent.complete) return { text: 'Awaiting Scores', color: '#E87700' };
		if (currentEventIdx < nextUpIndex || end < now) return { text: 'Past Event', color: '#DB5A0F' };
		if (currentEventIdx === nextUpIndex) return { text: 'Next Up', color: '#3EA702' };
		return { text: 'Future Event', color: '#339FF8' };
	});

	let timelineDots = $derived.by(() => {
		const startYear = 2013 + (sessionStore.season || 13);
		const now = new Date();
		const nowYear = now.getUTCFullYear();
		const nowMonth = now.getUTCMonth() + 1;

		let selYear = null;
		let selMonth = null;
		if (currentEvent?.start_weekend) {
			const sd = new Date(currentEvent.start_weekend);
			selYear = sd.getUTCFullYear();
			selMonth = sd.getUTCMonth() + 1;
		}

		return MONTH_NAMES.map((label, i) => {
			const totalMonths = 3 + i;
			const dotYear = startYear + Math.floor((totalMonths - 1) / 12);
			const dotMonth = ((totalMonths - 1) % 12) + 1;

			const eventIdx = events.findIndex((e) => {
				const d = new Date(e.start_weekend);
				return d.getUTCMonth() + 1 === dotMonth && d.getUTCFullYear() === dotYear;
			});

			let color = '#646464';
			if (dotYear === selYear && dotMonth === selMonth) color = '#008CFF';
			else if (dotYear === nowYear && dotMonth === nowMonth) color = '#f24949';
			else if (dotYear < nowYear || (dotYear === nowYear && dotMonth < nowMonth)) color = '#272727';

			return {
				label,
				color,
				eventIdx: eventIdx !== -1 ? eventIdx : null,
			};
		});
	});

	/**
	 * @param {number} targetIdx
	 * @param {number} delta
	 */
	function slideToIndex(targetIdx, delta) {
		if (!events.length || animating || targetIdx === currentEventIdx) return;
		animating = true;
		SoundManager.play('button');

		slideTransition = true;
		slideOffset = delta > 0 ? -100 : 100;

		setTimeout(() => {
			currentEventIdx = targetIdx;
			slideTransition = false;
			slideOffset = delta > 0 ? 100 : -100;

			requestAnimationFrame(() => {
				requestAnimationFrame(() => {
					slideTransition = true;
					slideOffset = 0;
					setTimeout(() => {
						animating = false;
					}, 150);
				});
			});
		}, 150);
	}

	/**
	 * @param {number} delta
	 */
	function changeEvent(delta) {
		if (!events.length) return;
		const next = (currentEventIdx + delta + events.length) % events.length;
		slideToIndex(next, delta);
	}

	/**
	 * @param {number | null | undefined} idx
	 */
	function jumpToEvent(idx) {
		if (idx === null || idx === undefined || idx === currentEventIdx) return;
		slideToIndex(idx, idx > currentEventIdx ? 1 : -1);
	}

	function handleSearch() {
		const q = searchQuery.trim().toLowerCase();
		if (!q) {
			searchChips = null;
			return;
		}
		const matches = events
			.map((e, i) => (e.name.toLowerCase().includes(q) ? i : -1))
			.filter((i) => i !== -1);

		if (matches.length === 1) {
			searchChips = null;
			jumpToEvent(matches[0]);
			return;
		}
		searchChips = matches;
	}

	/**
	 * @param {import('$lib/types.js').EventRow | null} event
	 */
	function openEventDetail(event) {
		if (!event) return;
		detailEvent = event;
		activeTab = null;
		tabError = '';
		SoundManager.play('loaded');
	}

	/**
	 * @param {'all' | 'me' | 'league'} tab
	 * @param {boolean} [silent]
	 */
	async function selectScoreTab(tab, silent = false) {
		if (!detailEvent || (activeTab === tab && !tabError)) return;
		const seq = ++scoreTabSeq;
		activeTab = tab;
		tabError = '';
		if (!silent) SoundManager.play('button');

		const eid = detailEvent.id;
		if (detailCache[eid]?.[tab] !== undefined) {
			tabLoading = false;
			return;
		}

		tabLoading = true;
		try {
			/** @type {unknown} */
			let result = null;
			if (tab === 'all') {
				const res = await apiRequest(`/api/events/${eid}/standings`);
				result = res.standings || [];
			} else if (tab === 'me') {
				const res = await apiRequest(`/api/events/${eid}/user-scores`);
				result = res.scores;
			} else {
				const res = await apiRequest(`/api/events/${eid}/league-scores`);
				result = res.scores;
			}

			if (seq !== scoreTabSeq || detailEvent?.id !== eid) return;
			detailCache = {
				...detailCache,
				[eid]: {
					...(detailCache[eid] || {}),
					[tab]: result,
				},
			};
		} catch (err) {
			if (seq !== scoreTabSeq) return;
			const msg = err instanceof Error ? err.message : String(err);
			tabError = `Failed to load data: ${msg}`;
		} finally {
			if (seq === scoreTabSeq) {
				tabLoading = false;
			}
		}
	}

	/**
	 * @param {import('$lib/types.js').EventStandingRow[]} entries
	 * @returns {[number, import('$lib/types.js').EventStandingRow[]][]}
	 */
	function groupByRank(entries) {
		/** @type {Record<number, import('$lib/types.js').EventStandingRow[]>} */
		const groups = {};
		for (const e of entries || []) {
			if (!groups[e.rank]) groups[e.rank] = [];
			groups[e.rank].push(e);
		}
		return Object.entries(groups)
			.map(
				([k, v]) =>
					/** @type {[number, import('$lib/types.js').EventStandingRow[]]} */ ([Number(k), v]),
			)
			.sort((a, b) => a[0] - b[0]);
	}

	/**
	 * @template T
	 * @param {T[]} arr
	 * @returns {T[][]}
	 */
	function chunkFour(arr) {
		/** @type {T[][]} */
		const chunks = [];
		for (let i = 0; i < arr.length; i += 4) {
			chunks.push(arr.slice(i, i + 4));
		}
		return chunks;
	}

	let allStandingsData = $derived(
		detailEvent && activeTab === 'all' ? detailCache[detailEvent.id]?.all : undefined,
	);
	let myScoresData = $derived(
		detailEvent && activeTab === 'me' ? detailCache[detailEvent.id]?.me : undefined,
	);
	let leagueScoresData = $derived(
		detailEvent && activeTab === 'league' ? detailCache[detailEvent.id]?.league : undefined,
	);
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
{:else if !detailEvent}
	<div
		class="flex flex-1 flex-col items-center justify-between gap-4 overflow-y-auto px-4 py-3.75 sm:px-12.5"
	>
		<!-- top header -->
		<div
			class="flex w-full max-w-275 flex-col items-center gap-3 md:grid md:grid-cols-3 md:items-start md:gap-5"
		>
			<div class="hidden md:block"></div>
			<h1
				class="text-center text-[32px] leading-none font-bold whitespace-nowrap sm:text-[48px] md:text-[64px]"
			>
				CPT Season {toRoman(sessionStore.season)}
			</h1>
			<div class="flex justify-center md:justify-end md:pr-2.5">
				<button
					type="button"
					class="btn-a"
					onclick={() => {
						SoundManager.play('loaded');
						goto('/qualified');
					}}
				>
					Qualified
				</button>
			</div>
		</div>

		<!-- search bar + chips -->
		<div class="flex w-full flex-col items-center gap-1.5">
			<form
				onsubmit={(e) => {
					e.preventDefault();
					handleSearch();
				}}
				class="flex w-full max-w-105 items-center justify-center gap-2 py-1"
			>
				<input
					type="text"
					placeholder="Search events..."
					bind:value={searchQuery}
					class="h-8.5 max-w-75 min-w-0 flex-1 rounded-lg border-2 border-[#2A3380] bg-card-bg px-2.5 text-[13px] text-white placeholder-[#AAAAAA] outline-none focus:border-btn-primary"
				/>
				<button
					type="submit"
					class="btn-a flex h-8.5 w-18 shrink-0 items-center justify-center py-0 sm:w-25"
				>
					Go
				</button>
			</form>

			<div class="flex min-h-9 flex-wrap items-center justify-center gap-2">
				{#if searchChips !== null}
					{#if searchChips.length === 0}
						<span class="text-[12px] text-[#888888]">No match found.</span>
					{:else}
						{#each searchChips.slice(0, 6) as idx (idx)}
							{const name = $derived(events[idx]?.name || '?')}
							{const display = $derived(name.length > 15 ? `${name.slice(0, 15)}…` : name)}
							{const isCur = $derived(idx === currentEventIdx)}
							<button
								type="button"
								class="h-7 cursor-pointer rounded-md border px-3 text-[12px] text-white transition-colors hover:border-[#7755FF] hover:bg-[#2A1D7A]"
								style="background-color: {isCur ? '#4200FF' : '#1A1F4D'}; border-color: {isCur
									? '#7755FF'
									: '#2A3380'};"
								onclick={() => {
									searchChips = null;
									searchQuery = '';
									jumpToEvent(idx);
								}}
							>
								{display}
							</button>
						{/each}
						{#if searchChips.length > 6}
							<span class="text-[12px] text-[#555555]">+{searchChips.length - 6} more</span>
						{/if}
					{/if}
				{/if}
			</div>
		</div>

		<!-- carousel -->
		<div class="flex w-full max-w-243.5 items-center justify-center gap-1 sm:gap-3">
			<button
				type="button"
				class="flex h-auto w-9 shrink-0 cursor-pointer items-center justify-center bg-transparent py-4 sm:w-16 md:h-80 md:w-31.25"
				onclick={() => changeEvent(-1)}
				aria-label="Previous event"
			>
				<img src="/icons/arrow_left.svg" alt="Previous" class="size-6 sm:size-8" />
			</button>

			<div
				class="relative h-auto max-w-175 min-w-0 flex-1 overflow-hidden md:h-80 md:w-175 md:flex-none"
			>
				{#if currentEvent}
					<button
						type="button"
						onclick={() => openEventDetail(currentEvent)}
						class="flex h-auto w-full cursor-pointer flex-col-reverse items-center gap-4 rounded-xl border-2 border-white bg-card-bg p-4 text-center sm:flex-row sm:gap-7.5 sm:py-7.5 sm:pr-7.5 sm:pl-10 sm:text-left md:h-80"
						style="transform: translateX({slideOffset}%); transition: {slideTransition
							? 'transform 150ms cubic-bezier(0.33, 1, 0.68, 1)'
							: 'none'};"
					>
						<div class="flex h-full min-w-0 flex-1 flex-col justify-center gap-2 sm:gap-3">
							<h2 class="text-xl/tight font-bold wrap-break-word text-white sm:text-[26px]">
								{currentEvent.name || 'N/A'}
							</h2>
							<p class="text-[15px] text-[#AAAAAA] sm:text-[18px]">
								{formatUtcTimestamp(currentEvent.start_weekend, 'date')}
							</p>
							<p class="text-[14px] text-[#666666] sm:text-[16px]">
								{currentEvent.tier > 0 ? `Tier ${currentEvent.tier}` : 'Non-standard Tier'}
							</p>
							<div class="hidden flex-1 sm:block"></div>
							<span class="text-[13px] text-white">Click to view details →</span>
						</div>

						{#key currentEvent.id}
							<img
								src={currentEvent.image_url}
								alt={currentEvent.name}
								onerror={fallbackImg('/images/event_placeholder.png')}
								class="size-37.5 shrink-0 object-contain sm:size-55 md:size-65"
							/>
						{/key}
					</button>
				{/if}
			</div>

			<button
				type="button"
				class="flex h-auto w-9 shrink-0 cursor-pointer items-center justify-center bg-transparent py-4 sm:w-16 md:h-80 md:w-31.25"
				onclick={() => changeEvent(1)}
				aria-label="Next event"
			>
				<img src="/icons/arrow_right.svg" alt="Next" class="size-6 sm:size-8" />
			</button>
		</div>

		<!-- status pill -->
		<div
			class="w-50 rounded-lg px-2.5 py-1.5 text-center text-[16px] font-bold text-white sm:text-[18px]"
			style="background-color: {statusBadge.color};"
		>
			{statusBadge.text}
		</div>

		<!-- 13-month timeline -->
		<div class="w-full overflow-x-auto pb-2">
			<div class="mx-auto flex w-max flex-col items-center gap-1">
				<div class="flex items-center justify-center">
					{#each timelineDots as dot, i (i)}
						<button
							type="button"
							disabled={dot.eventIdx === null}
							onclick={() => jumpToEvent(dot.eventIdx)}
							class="flex w-10 items-center justify-center border-0 bg-transparent {dot.eventIdx !==
							null
								? 'cursor-pointer'
								: 'cursor-default'}"
							aria-label={dot.label}
						>
							<span class="block size-3 rounded-full" style="background-color: {dot.color};"></span>
						</button>
						{#if i < timelineDots.length - 1}
							<div class="h-0.5 w-10 bg-[#333]"></div>
						{/if}
					{/each}
				</div>

				<div class="flex items-center justify-center">
					{#each timelineDots as dot, i (i)}
						<button
							type="button"
							disabled={dot.eventIdx === null}
							onclick={() => jumpToEvent(dot.eventIdx)}
							class="w-10 border-0 bg-transparent text-center text-[12px] font-bold text-[#AAAAAA] {dot.eventIdx !==
							null
								? 'cursor-pointer hover:text-white'
								: 'cursor-default'}"
						>
							{dot.label}
						</button>
						{#if i < timelineDots.length - 1}
							<div class="w-10"></div>
						{/if}
					{/each}
				</div>
			</div>
		</div>
	</div>
{:else}
	<!-- event detail view -->
	<div
		class="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4 md:flex-row md:overflow-hidden"
	>
		<!-- left side -->
		<div class="flex w-full shrink-0 flex-col items-center justify-between gap-4 py-2 md:w-[320px]">
			<div class="hidden md:block"></div>
			<div class="flex flex-col items-center gap-2 text-center sm:gap-3">
				<img
					src={detailEvent.image_url}
					alt={detailEvent.name}
					onerror={fallbackImg('/images/event_placeholder.png')}
					class="size-45 object-contain md:size-75"
				/>
				<h2 class="max-w-70 text-[22px] leading-tight font-bold wrap-break-word md:text-[28px]">
					{detailEvent.name || 'N/A'}
				</h2>
				<p class="text-[16px] font-bold md:text-[20px]">
					{formatUtcTimestamp(detailEvent.start_weekend, 'date')}
				</p>
				<p class="text-[16px] font-bold md:text-[20px]">
					{detailEvent.tier > 0 ? `Tier ${detailEvent.tier}` : 'Non-standard Tier'}
				</p>
			</div>

			<button
				type="button"
				class="btn-e w-25"
				onclick={() => {
					SoundManager.play('error');
					detailEvent = null;
				}}
			>
				Back
			</button>
		</div>

		<!-- right side -->
		<div class="flex min-h-105 flex-1 flex-col gap-3 md:min-h-0">
			<div class="grid grid-cols-3 gap-2">
				<button
					type="button"
					class={activeTab === 'all' ? 'btn-a-active' : 'btn-a'}
					onclick={() => selectScoreTab('all')}
				>
					All
				</button>
				<button
					type="button"
					class={activeTab === 'me' ? 'btn-a-active' : 'btn-a'}
					onclick={() => selectScoreTab('me')}
				>
					Me
				</button>
				<button
					type="button"
					class={activeTab === 'league' ? 'btn-a-active' : 'btn-a'}
					onclick={() => selectScoreTab('league')}
				>
					League
				</button>
			</div>

			<div
				class="flex min-h-0 flex-1 flex-col overflow-y-auto rounded-lg border-2 border-white p-2.5"
			>
				{#if !activeTab}
					<div class="flex flex-1 items-center justify-center">
						<EmptyLogo />
					</div>
				{:else if tabLoading}
					<div class="flex flex-1 items-center justify-center">
						<Spinner size={32} />
					</div>
				{:else if tabError}
					<div class="flex flex-1 items-center justify-center text-center text-white">
						{tabError}
					</div>
				{:else if activeTab === 'all'}
					{#if !allStandingsData || allStandingsData.length === 0}
						<div class="flex flex-1 items-center justify-center">No data available</div>
					{:else}
						<div class="flex flex-col gap-7.5">
							{#each groupByRank(allStandingsData) as [rank, players] (rank)}
								{const rankFontSize = $derived(Math.max(20, Math.round(24 - (rank - 1) * 1.2)))}
								<div
									class="flex flex-col gap-5 rounded-lg border-2 border-[#444444] bg-card-bg pt-2.5 pb-5"
								>
									<div class="text-center font-bold" style="font-size:{rankFontSize}px;">
										{formatRankText(rank, players[0]?.points ?? 0)}
									</div>
									{#each chunkFour(players) as chunk, ci (ci)}
										{const imgSize = $derived(
											Math.min(Math.max(80, 200 - (chunk.length - 1) * 25), 200),
										)}
										<div
											class="flex flex-wrap items-center justify-center gap-3.75 {rank <= 3
												? 'py-3'
												: ''}"
										>
											{#each chunk as p (p.player)}
												<div class="flex flex-col items-center gap-1">
													<div
														style={RANK_GLOW[rank]
															? `filter: drop-shadow(0 0 14px ${RANK_GLOW[rank]});`
															: ''}
													>
														<HoverImage
															src={getPlayerUrl(p.player)}
															alt={p.player}
															size={imgSize}
															tooltip={p.player}
														/>
													</div>
													<span class="text-center text-[13px] font-bold">{p.player}</span>
												</div>
											{/each}
										</div>
									{/each}
								</div>
							{/each}
						</div>
					{/if}
				{:else if activeTab === 'me'}
					{#if !myScoresData || myScoresData.length === 0}
						<div class="flex flex-1 items-center justify-center">
							No active team found for this event.
						</div>
					{:else}
						{const totalPts = $derived(myScoresData.reduce((s, p) => s + (p.points || 0), 0))}
						<div class="flex flex-1 flex-col items-center justify-center gap-7.5">
							<div
								class="flex flex-wrap items-center justify-center gap-7.5 rounded-sm border-2 border-[#444444] bg-card-bg px-6 py-5"
							>
								{#each myScoresData as p (p.player)}
									{const inactive = $derived(p.rank === null || p.points === 0)}
									<div class="flex flex-col items-center gap-1">
										<HoverImage src={getPlayerUrl(p.player)} alt={p.player} size={125} {inactive} />
										<span class="text-center font-bold">{p.player}</span>
										<span class="text-center text-[14px]">
											{formatRankText(p.rank, p.points)}
										</span>
									</div>
								{/each}
							</div>
							<div class="text-[20px] font-bold text-gain">+{totalPts} pts</div>
						</div>
					{/if}
				{:else if activeTab === 'league'}
					{#if !leagueScoresData || leagueScoresData.length === 0}
						<div class="flex flex-1 items-center justify-center">
							No active teams found for this event.
						</div>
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
						<div class="flex flex-col gap-5">
							{#each rankedMembers as entry (entry.user_id)}
								<div
									class="flex flex-col gap-2.5 rounded-lg border-2 border-[#444444] bg-card-bg p-3.75"
								>
									<div class="flex items-center gap-3">
										<span class="w-10 text-[20px] font-bold text-[#AAAAAA]">#{entry.rank}</span>
										<span class="flex-1 text-[20px] font-bold">{entry.memberName}</span>
										<span class="text-[18px] font-bold text-gain">+{entry.total_points} pts</span>
									</div>
									<div class="h-px bg-[#333333]"></div>
									<div class="flex flex-wrap items-center justify-around gap-3.75">
										{#each Object.entries(entry.players) as [playerName, info] (playerName)}
											{const inactive = $derived(info.rank === null || info.points === 0)}
											<div class="flex flex-col items-center gap-1">
												<HoverImage
													src={getPlayerUrl(playerName)}
													alt={playerName}
													size={100}
													{inactive}
													tooltip={playerName}
												/>
												<span class="text-center text-[13px] font-bold">{playerName}</span>
												<span class="text-center text-[12px] font-bold">
													{formatRankText(info.rank, info.points)}
												</span>
											</div>
										{/each}
									</div>
								</div>
							{/each}
						</div>
					{/if}
				{/if}
			</div>
		</div>
	</div>
{/if}
<!-- end of markup -->
