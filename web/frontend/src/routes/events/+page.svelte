<script>
	import { goto } from '$app/navigation';
	import EmptyLogo from '$lib/components/EmptyLogo.svelte';
	import HoverImage from '$lib/components/HoverImage.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import { apiRequest } from '$lib/controllers/apiClient.js';
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';
	import {
		fallbackImg,
		formatRankText,
		formatUtcTimestamp,
		getPlayerUrl,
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
			currentEventIdx = nextUpIndex;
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
	 * @property {Record<string, Record<string, { points: number, rank: number | null }>> | null} [league]
	 */
	/** @type {Record<number, DetailCacheEntry>} */
	let detailCache = $state({});
	let tabLoading = $state(false);
	let tabError = $state('');

	$effect(() => {
		sessionStore.activeHelpKey = 'events';
		sessionStore.showRefreshButton = false;
		sessionStore.refreshHandler = null;
	});

	let currentEvent = $derived(events[currentEventIdx] || null);

	let statusBadge = $derived.by(() => {
		if (!currentEvent) return { text: '', color: '#339FF8' };
		const now = Date.now();
		const start = new Date(currentEvent.start_weekend).getTime();
		const end = new Date(currentEvent.end_date).getTime();
		if (start <= now && now <= end) return { text: 'Live!', color: '#B0131E' };
		if (currentEventIdx < nextUpIndex) return { text: 'Past Event', color: '#DB5A0F' };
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
	 */
	async function selectScoreTab(tab) {
		if (!detailEvent || activeTab === tab) return;
		activeTab = tab;
		tabError = '';
		SoundManager.play('button');

		const eid = detailEvent.id;
		if (detailCache[eid]?.[tab] !== undefined) {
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

			detailCache = {
				...detailCache,
				[eid]: {
					...(detailCache[eid] || {}),
					[tab]: result,
				},
			};
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			tabError = `Failed to load data: ${msg}`;
		} finally {
			tabLoading = false;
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
{#if !detailEvent}
	<div
		class="flex-1 flex flex-col items-center justify-between px-4 sm:px-[50px] py-[15px] gap-4 overflow-y-auto"
	>
		<!-- top header -->
		<div
			class="w-full max-w-[1100px] flex flex-col md:grid md:grid-cols-3 items-center md:items-start gap-3 md:gap-5"
		>
			<div class="hidden md:block"></div>
			<h1
				class="text-[32px] sm:text-[48px] md:text-[64px] font-bold text-center leading-none whitespace-nowrap"
			>
				CPT Season XIII
			</h1>
			<div class="flex justify-center md:justify-end md:pr-[10px]">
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
		<div class="flex flex-col items-center gap-[6px] w-full">
			<form
				onsubmit={(e) => {
					e.preventDefault();
					handleSearch();
				}}
				class="w-full max-w-[420px] flex items-center justify-center gap-2 py-1"
			>
				<input
					type="text"
					placeholder="Search events..."
					bind:value={searchQuery}
					class="flex-1 min-w-0 max-w-[300px] h-[34px] bg-card-bg text-white border-2 border-[#2A3380] focus:border-[#4200FF] rounded-[8px] px-[10px] text-[13px] outline-none placeholder-[#AAAAAA]"
				/>
				<button
					type="submit"
					class="btn-a w-[72px] sm:w-[100px] h-[34px] py-0 flex items-center justify-center shrink-0"
				>
					Go
				</button>
			</form>

			<div class="min-h-[36px] flex flex-wrap items-center justify-center gap-2">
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
								class="h-[28px] px-[12px] rounded-[6px] text-[12px] text-white cursor-pointer border transition-colors hover:bg-[#2A1D7A] hover:border-[#7755FF]"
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
		<div class="w-full max-w-[974px] flex items-center justify-center gap-1 sm:gap-[12px]">
			<button
				type="button"
				class="w-[36px] sm:w-[64px] md:w-[125px] h-auto py-4 md:h-[320px] flex items-center justify-center bg-transparent cursor-pointer shrink-0"
				onclick={() => changeEvent(-1)}
				aria-label="Previous event"
			>
				<img src="/icons/arrow_left.svg" alt="Previous" class="w-6 h-6 sm:w-8 sm:h-8" />
			</button>

			<div
				class="flex-1 min-w-0 max-w-[700px] md:w-[700px] md:flex-none h-auto md:h-[320px] overflow-hidden relative"
			>
				{#if currentEvent}
					<button
						type="button"
						onclick={() => openEventDetail(currentEvent)}
						class="w-full h-auto md:h-[320px] bg-card-bg border-2 border-white rounded-[12px] p-4 sm:pl-[40px] sm:pr-[30px] sm:py-[30px] flex flex-col-reverse sm:flex-row items-center gap-4 sm:gap-[30px] text-center sm:text-left cursor-pointer"
						style="transform: translateX({slideOffset}%); transition: {slideTransition
							? 'transform 150ms cubic-bezier(0.33, 1, 0.68, 1)'
							: 'none'};"
					>
						<div class="flex-1 flex flex-col justify-center gap-2 sm:gap-[12px] h-full min-w-0">
							<h2 class="text-[20px] sm:text-[26px] font-bold text-white leading-tight break-words">
								{currentEvent.name || 'N/A'}
							</h2>
							<p class="text-[15px] sm:text-[18px] text-[#AAAAAA]">
								{formatUtcTimestamp(currentEvent.start_weekend, 'date')}
							</p>
							<p class="text-[14px] sm:text-[16px] text-[#666666]">
								{currentEvent.tier > 0 ? `Tier ${currentEvent.tier}` : 'Non-standard Tier'}
							</p>
							<div class="hidden sm:block flex-1"></div>
							<span class="text-[13px] text-white">Click to view details →</span>
						</div>

						<img
							src={currentEvent.image_url}
							alt={currentEvent.name}
							onerror={fallbackImg('/images/event_placeholder.png')}
							class="w-[150px] h-[150px] sm:w-[220px] sm:h-[220px] md:w-[260px] md:h-[260px] object-contain shrink-0"
						/>
					</button>
				{/if}
			</div>

			<button
				type="button"
				class="w-[36px] sm:w-[64px] md:w-[125px] h-auto py-4 md:h-[320px] flex items-center justify-center bg-transparent cursor-pointer shrink-0"
				onclick={() => changeEvent(1)}
				aria-label="Next event"
			>
				<img src="/icons/arrow_right.svg" alt="Next" class="w-6 h-6 sm:w-8 sm:h-8" />
			</button>
		</div>

		<!-- status pill -->
		<div
			class="w-[200px] text-center text-[16px] sm:text-[18px] font-bold text-white px-[10px] py-[6px] rounded-[8px]"
			style="background-color: {statusBadge.color};"
		>
			{statusBadge.text}
		</div>

		<!-- 13-month timeline -->
		<div class="w-full overflow-x-auto pb-2">
			<div class="w-max mx-auto flex flex-col items-center gap-1">
				<div class="flex items-center justify-center">
					{#each timelineDots as dot, i (i)}
						<button
							type="button"
							disabled={dot.eventIdx === null}
							onclick={() => jumpToEvent(dot.eventIdx)}
							class="w-[40px] flex items-center justify-center bg-transparent border-0 {dot.eventIdx !==
							null
								? 'cursor-pointer'
								: 'cursor-default'}"
							aria-label={dot.label}
						>
							<span
								class="w-[12px] h-[12px] rounded-full block"
								style="background-color: {dot.color};"
							></span>
						</button>
						{#if i < timelineDots.length - 1}
							<div class="w-[40px] h-[2px] bg-[#333]"></div>
						{/if}
					{/each}
				</div>

				<div class="flex items-center justify-center">
					{#each timelineDots as dot, i (i)}
						<button
							type="button"
							disabled={dot.eventIdx === null}
							onclick={() => jumpToEvent(dot.eventIdx)}
							class="w-[40px] text-center text-[12px] font-bold text-[#AAAAAA] bg-transparent border-0 {dot.eventIdx !==
							null
								? 'cursor-pointer hover:text-white'
								: 'cursor-default'}"
						>
							{dot.label}
						</button>
						{#if i < timelineDots.length - 1}
							<div class="w-[40px]"></div>
						{/if}
					{/each}
				</div>
			</div>
		</div>
	</div>
{:else}
	<!-- event detail view -->
	<div
		class="flex-1 flex flex-col md:flex-row min-h-0 overflow-y-auto md:overflow-hidden p-4 gap-5"
	>
		<!-- left side -->
		<div class="w-full md:w-[320px] flex flex-col items-center justify-between py-2 gap-4 shrink-0">
			<div class="hidden md:block"></div>
			<div class="flex flex-col items-center gap-2 sm:gap-3 text-center">
				<img
					src={detailEvent.image_url}
					alt={detailEvent.name}
					onerror={fallbackImg('/images/event_placeholder.png')}
					class="w-[180px] h-[180px] md:w-[300px] md:h-[300px] object-contain"
				/>
				<h2 class="text-[22px] md:text-[28px] font-bold leading-tight max-w-[280px] break-words">
					{detailEvent.name || 'N/A'}
				</h2>
				<p class="text-[16px] md:text-[20px] font-bold">
					{formatUtcTimestamp(detailEvent.start_weekend, 'date')}
				</p>
				<p class="text-[16px] md:text-[20px] font-bold">
					{detailEvent.tier > 0 ? `Tier ${detailEvent.tier}` : 'Non-standard Tier'}
				</p>
			</div>

			<button
				type="button"
				class="btn-e w-[100px]"
				onclick={() => {
					SoundManager.play('error');
					detailEvent = null;
				}}
			>
				Back
			</button>
		</div>

		<!-- right side -->
		<div class="flex-1 flex flex-col min-h-[420px] md:min-h-0 gap-3">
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
				class="flex-1 min-h-0 border-2 border-white rounded-[8px] overflow-y-auto p-[10px] flex flex-col"
			>
				{#if !activeTab}
					<div class="flex-1 flex items-center justify-center">
						<EmptyLogo />
					</div>
				{:else if tabLoading}
					<div class="flex-1 flex items-center justify-center">
						<Spinner size={32} />
					</div>
				{:else if tabError}
					<div class="flex-1 flex items-center justify-center text-center text-white">
						{tabError}
					</div>
				{:else if activeTab === 'all'}
					{#if !allStandingsData || allStandingsData.length === 0}
						<div class="flex-1 flex items-center justify-center">No data available</div>
					{:else}
						<div class="flex flex-col gap-[30px]">
							{#each groupByRank(allStandingsData) as [rank, players] (rank)}
								{const rankFontSize = $derived(Math.max(20, Math.round(24 - (rank - 1) * 1.2)))}
								<div
									class="bg-card-bg border-2 border-[#444444] rounded-[8px] pt-[10px] pb-[20px] flex flex-col gap-[20px]"
								>
									<div class="font-bold text-center" style="font-size:{rankFontSize}px;">
										{formatRankText(rank, players[0]?.points ?? 0)}
									</div>
									{#each chunkFour(players) as chunk, ci (ci)}
										{const imgSize = $derived(
											Math.min(Math.max(80, 200 - (chunk.length - 1) * 25), 200),
										)}
										<div
											class="flex items-center justify-center gap-[15px] flex-wrap {rank <= 3
												? 'py-[12px]'
												: ''}"
										>
											{#each chunk as p (p.player)}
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
											{/each}
										</div>
									{/each}
								</div>
							{/each}
						</div>
					{/if}
				{:else if activeTab === 'me'}
					{#if !myScoresData || myScoresData.length === 0}
						<div class="flex-1 flex items-center justify-center">
							No active team found for this event.
						</div>
					{:else}
						{const totalPts = $derived(myScoresData.reduce((s, p) => s + (p.points || 0), 0))}
						<div class="flex-1 flex flex-col items-center justify-center gap-[30px]">
							<div
								class="bg-card-bg border-2 border-[#444444] rounded-[4px] py-[20px] px-6 flex flex-wrap items-center justify-center gap-[30px]"
							>
								{#each myScoresData as p (p.player)}
									{const inactive = $derived(p.rank === null || p.points === 0)}
									<div class="flex flex-col items-center gap-1">
										<HoverImage src={getPlayerUrl(p.player)} alt={p.player} size={125} {inactive} />
										<span class="font-bold text-center">{p.player}</span>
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
					{#if !leagueScoresData || Object.keys(leagueScoresData).length === 0}
						<div class="flex-1 flex items-center justify-center">
							No active teams found for this event.
						</div>
					{:else}
						{const sortedMembers = $derived(
							Object.entries(leagueScoresData).sort(
								(a, b) =>
									Object.values(b[1]).reduce((s, x) => s + x.points, 0) -
									Object.values(a[1]).reduce((s, x) => s + x.points, 0),
							),
						)}
						<div class="flex flex-col gap-[20px]">
							{#each sortedMembers as [memberName, players], idx (memberName)}
								{const totalPts = $derived(
									Object.values(players).reduce((s, x) => s + x.points, 0),
								)}
								<div
									class="bg-card-bg border-2 border-[#444444] rounded-[8px] p-[15px] flex flex-col gap-[10px]"
								>
									<div class="flex items-center gap-3">
										<span class="text-[20px] font-bold text-[#AAAAAA] w-[40px]">#{idx + 1}</span>
										<span class="text-[20px] font-bold flex-1">{memberName}</span>
										<span class="text-[18px] font-bold text-gain">+{totalPts} pts</span>
									</div>
									<div class="h-[1px] bg-[#333333]"></div>
									<div class="flex flex-wrap items-center justify-around gap-[15px]">
										{#each Object.entries(players) as [playerName, info] (playerName)}
											{const inactive = $derived(info.rank === null || info.points === 0)}
											<div class="flex flex-col items-center gap-1">
												<HoverImage
													src={getPlayerUrl(playerName)}
													alt={playerName}
													size={100}
													{inactive}
													tooltip={playerName}
												/>
												<span class="text-[12px] font-bold text-center">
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
