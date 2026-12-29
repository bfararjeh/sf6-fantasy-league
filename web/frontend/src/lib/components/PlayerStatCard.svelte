<script>
	import PointsChart from '$lib/components/PointsChart.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import WorldMap from '$lib/components/WorldMap.svelte';
	import { SoundManager } from '$lib/controllers/soundManager.js';
	import { fallbackImg, formatUtcTimestamp, getFlagUrl, getPlayerUrl } from '$lib/utils/misc.js';

	/**
	 * @type {{
	 *   name?: string,
	 *   region?: string,
	 *   points?: number,
	 *   overallRank?: number | null,
	 *   totalPlayers?: number | null,
	 *   regionRank?: number | null,
	 *   regionTotal?: number | null,
	 *   teamTotalPoints?: number | null,
	 *   joinedAt?: string,
	 *   leftAt?: string | null,
	 *   showTenure?: boolean,
	 *   showPortrait?: boolean,
	 *   loading?: boolean,
	 *   timeline?: import('$lib/types.js').TimelineEntry[],
	 *   showEventList?: boolean,
	 *   eventSeason?: number | null,
	 * }}
	 */
	let {
		name = '-',
		region = 'Unknown',
		points = 0,
		overallRank = null,
		totalPlayers = null,
		regionRank = null,
		regionTotal = null,
		teamTotalPoints = null,
		joinedAt = '',
		leftAt = null,
		showTenure = false,
		showPortrait = true,
		loading = false,
		timeline = [],
		showEventList = false,
		eventSeason = null,
	} = $props();

	/**
	 * @param {number | null | undefined} rank
	 * @returns {string}
	 */
	function rankColor(rank) {
		if (rank === 1) return 'text-rank-gold';
		if (rank === 2) return 'text-rank-silver';
		if (rank === 3) return 'text-rank-bronze';
		return 'text-white';
	}

	let hasTeamShare = $derived(teamTotalPoints !== null && teamTotalPoints !== undefined);
	let teamShare = $derived(
		teamTotalPoints && teamTotalPoints > 0
			? `${Math.round((points / teamTotalPoints) * 100)}%`
			: '-',
	);

	let bestGained = $derived(
		timeline.length ? Math.max(...timeline.map((e) => Number(e.points_gained) || 0)) : 0,
	);
	let worstGained = $derived(
		timeline.length ? Math.min(...timeline.map((e) => Number(e.points_gained) || 0)) : 0,
	);
	let avgGained = $derived.by(() => {
		if (!timeline.length) return 0;
		const total = timeline.reduce((s, e) => s + (Number(e.points_gained) || 0), 0);
		return Math.round((total / timeline.length) * 10) / 10;
	});

	let joinedStr = $derived(joinedAt ? formatUtcTimestamp(joinedAt, 'date') : 'N/A');
	let leftStr = $derived(leftAt ? formatUtcTimestamp(leftAt, 'date') : 'Present');

	let hoveredIndex = $state(/** @type {number | null} */ (null));
	$effect(() => {
		void name;
		void timeline;
		hoveredIndex = null;
	});
</script>

{#snippet playerIdentity(/** @type {boolean} */ centerMobile)}
	<div class="flex min-w-0 flex-col gap-1">
		<h3 class="text-2xl font-bold wrap-break-word lg:text-3xl 2xl:text-4xl">{name}</h3>
		<div
			class="flex items-center gap-2 text-sm text-white/70 lg:text-lg {centerMobile
				? 'justify-center sm:justify-start'
				: ''}"
		>
			<span>{region}</span>
			<img
				src={getFlagUrl(region)}
				alt={region}
				onerror={fallbackImg('/icons/flags/placeholder.png')}
				class="h-3.5 w-5 object-contain"
			/>
		</div>
		{#if overallRank !== null || regionRank !== null}
			<div
				class="flex flex-wrap items-center gap-x-3 gap-y-0.5 pt-1 text-xs font-bold tabular-nums lg:text-sm {centerMobile
					? 'justify-center sm:justify-start'
					: ''}"
			>
				{#if overallRank !== null}
					<span class="flex items-center gap-1 {rankColor(overallRank)}">
						<span>#{overallRank}</span>
						{#if totalPlayers}
							<span class="font-normal text-white/50">/ {totalPlayers}</span>
						{/if}
						<span class="font-normal text-white/60">Overall</span>
					</span>
				{/if}
				{#if regionRank !== null}
					<span class="flex items-center gap-1 {rankColor(regionRank)}">
						<span>#{regionRank}</span>
						{#if regionTotal}
							<span class="font-normal text-white/50">/ {regionTotal}</span>
						{/if}
						<span class="font-normal text-white/60">in {region}</span>
					</span>
				{/if}
			</div>
		{/if}
		{#if showTenure}
			<p class="text-xs text-white/50 lg:text-sm">{joinedStr} - {leftStr}</p>
		{/if}
	</div>
{/snippet}

<!-- markup -->
<div class="flex w-full flex-col gap-6">
	<!-- top row: portrait (optional) + identity + world map -->
	{#if showPortrait}
		<div class="flex flex-col items-center gap-6 lg:flex-row lg:justify-between lg:gap-8">
			<div class="flex min-w-0 flex-col items-center gap-4 text-center sm:flex-row sm:text-left">
				<img
					src={getPlayerUrl(name)}
					alt={name}
					onerror={fallbackImg('/images/uni_placeholder.png')}
					class="size-36 shrink-0 rounded-md border-2 border-white object-cover lg:size-44 2xl:size-52"
				/>
				{@render playerIdentity(true)}
			</div>

			<WorldMap {region} />
		</div>
	{:else}
		<div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between lg:gap-8">
			{@render playerIdentity(false)}

			<div class="shrink-0">
				<WorldMap {region} compact />
			</div>
		</div>
	{/if}

	<!-- stats row -->
	<div
		class="grid grid-cols-2 gap-4 rounded-lg bg-card-bg p-4 lg:p-5 {hasTeamShare
			? 'sm:grid-cols-3 lg:grid-cols-6 lg:gap-0 lg:divide-x lg:divide-white/10'
			: 'sm:grid-cols-5 sm:gap-0 sm:divide-x sm:divide-white/10'}"
	>
		<div class="flex flex-col items-center gap-0.5 px-2 text-center">
			<span class="text-xs text-white/60 lg:text-sm">Events Played</span>
			<span class="text-lg font-bold lg:text-2xl">{loading ? '-' : timeline.length}</span>
		</div>
		<div class="flex flex-col items-center gap-0.5 px-2 text-center">
			<span class="text-xs text-white/60 lg:text-sm">Total Points</span>
			<span class="text-lg font-bold text-gain lg:text-2xl">{points}</span>
		</div>
		{#if hasTeamShare}
			<div class="flex flex-col items-center gap-0.5 px-2 text-center">
				<span class="text-xs text-white/60 lg:text-sm">Team Share</span>
				<span class="text-lg font-bold lg:text-2xl">{teamShare}</span>
			</div>
		{/if}
		<div class="flex flex-col items-center gap-0.5 px-2 text-center">
			<span class="text-xs text-white/60 lg:text-sm">Avg / Event</span>
			<span class="text-lg font-bold lg:text-2xl">{loading ? '-' : avgGained}</span>
		</div>
		<div class="flex flex-col items-center gap-0.5 px-2 text-center">
			<span class="text-xs text-white/60 lg:text-sm">Best Event</span>
			<span class="text-lg font-bold lg:text-2xl">
				{loading || !timeline.length ? '-' : `+${bestGained}`}
			</span>
		</div>
		<div
			class="flex flex-col items-center gap-0.5 px-2 text-center {hasTeamShare
				? ''
				: 'col-span-2 sm:col-span-1'}"
		>
			<span class="text-xs text-white/60 lg:text-sm">Worst Event</span>
			<span class="text-lg font-bold lg:text-2xl">
				{loading || !timeline.length ? '-' : `+${worstGained}`}
			</span>
		</div>
	</div>

	<!-- chart -->
	{#if loading}
		<div class="flex h-56 items-center justify-center rounded-lg bg-card-bg lg:h-100">
			<Spinner size={40} />
		</div>
	{:else if timeline.length === 0}
		<div
			class="flex h-56 items-center justify-center rounded-lg bg-card-bg text-sm text-white/50 lg:h-100"
		>
			No event history yet.
		</div>
	{:else if showEventList}
		<div class="grid grid-cols-1 gap-4 lg:grid-cols-3 lg:gap-6">
			<div class="hidden lg:col-span-2 lg:block">
				<PointsChart
					{timeline}
					{joinedAt}
					activeIndex={hoveredIndex}
					onHover={(idx) => (hoveredIndex = idx)}
				/>
			</div>

			<div class="flex max-h-80 flex-col rounded-lg bg-card-bg p-4 lg:h-100 lg:max-h-none">
				<h4 class="border-b border-white/10 pb-2 text-sm font-bold text-white/80">
					Event Breakdown
				</h4>
				<div class="flex flex-1 flex-col gap-1 overflow-y-auto pt-2 pr-1">
					{#each timeline as entry, i (entry.event_id ?? `${entry.event_name}-${entry.event_date}-${i}`)}
						{const seasonSuffix = $derived(eventSeason ? `season=${eventSeason}` : '')}
						{const eventHref = $derived(
							entry.event_id !== null && entry.event_id !== undefined
								? `/events?event_id=${entry.event_id}${seasonSuffix ? `&${seasonSuffix}` : ''}`
								: seasonSuffix
									? `/events?${seasonSuffix}`
									: '/events',
						)}
						<a
							href={eventHref}
							onclick={() => SoundManager.play('loaded')}
							onmouseenter={() => (hoveredIndex = i)}
							onmouseleave={() => {
								if (hoveredIndex === i) hoveredIndex = null;
							}}
							onfocus={() => (hoveredIndex = i)}
							onblur={() => {
								if (hoveredIndex === i) hoveredIndex = null;
							}}
							class="flex items-center justify-between gap-3 rounded-md p-2 transition-colors {hoveredIndex ===
							i
								? 'bg-base'
								: 'hover:bg-base'}"
						>
							<div class="min-w-0">
								<p class="truncate text-sm font-bold" title={entry.event_name}>
									{entry.event_name}
								</p>
								<p class="text-xs text-white/50">
									{formatUtcTimestamp(entry.event_date, 'date')}
								</p>
							</div>
							<div class="shrink-0 text-right">
								<p class="text-sm font-bold text-gain">+{entry.points_gained} pts</p>
								<p class="text-xs text-white/70">#{entry.rank}</p>
							</div>
						</a>
					{/each}
				</div>
			</div>
		</div>
	{:else}
		<div class="hidden lg:block">
			<PointsChart {timeline} {joinedAt} />
		</div>
	{/if}
</div>
<!-- end of markup -->
