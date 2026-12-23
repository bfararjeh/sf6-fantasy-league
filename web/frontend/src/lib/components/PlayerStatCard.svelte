<script>
	import HoverImage from '$lib/components/HoverImage.svelte';
	import PointsChart from '$lib/components/PointsChart.svelte';
	import WorldMap from '$lib/components/WorldMap.svelte';
	import { fallbackImg, formatUtcTimestamp, getFlagUrl, getPlayerUrl } from '$lib/utils/misc.js';

	/**
	 * @type {{
	 *   name?: string,
	 *   region?: string,
	 *   points?: number,
	 *   joinedAt?: string,
	 *   leftAt?: string | null,
	 *   showTenure?: boolean,
	 *   timeline?: import('$lib/types.js').TimelineEntry[],
	 *   showEventList?: boolean,
	 * }}
	 */
	let {
		name = '-',
		region = 'Unknown',
		points = 0,
		joinedAt = '',
		leftAt = null,
		showTenure = false,
		timeline = [],
		showEventList = false,
	} = $props();

	let bestGained = $derived(
		timeline.length ? Math.max(...timeline.map((e) => e.points_gained)) : 0,
	);
	let worstGained = $derived(
		timeline.length ? Math.min(...timeline.map((e) => e.points_gained)) : 0,
	);
	let avgGained = $derived.by(() => {
		if (!timeline.length) return 0;
		const total = timeline.reduce((s, e) => s + (e.points_gained || 0), 0);
		return Math.round((total / timeline.length) * 10) / 10;
	});

	let joinedStr = $derived(joinedAt ? formatUtcTimestamp(joinedAt, 'date') : 'N/A');
	let leftStr = $derived(leftAt ? formatUtcTimestamp(leftAt, 'date') : 'Present');
</script>

<!-- markup -->
<div class="flex w-full flex-col gap-5">
	<!-- top row: portrait + world map -->
	<div class="flex flex-col items-center justify-center gap-6 lg:flex-row">
		<div class="flex shrink-0 flex-col items-center gap-2.5">
			<HoverImage
				src={getPlayerUrl(name)}
				alt={name}
				size={showTenure ? 180 : 160}
				borderColor="#FFFFFF"
				borderWidth={2}
			/>
			<div class="text-center leading-snug">
				<div class={showTenure ? 'text-[20px] font-bold' : 'text-[28px] font-bold'}>{name}</div>
				<div
					class="inline-flex items-center gap-1.5 text-[#BBBBBB] {showTenure
						? 'text-[16px]'
						: 'text-[18px]'}"
				>
					<span>{region}</span>
					<img
						src={getFlagUrl(region)}
						alt={region}
						onerror={fallbackImg('/icons/flags/placeholder.png')}
						class="h-3.5 w-5 object-contain"
					/>
				</div>
			</div>
			{#if showTenure}
				<div class="text-center text-[14px] text-[#BBBBBB]">
					{joinedStr} &nbsp;till&nbsp; {leftStr}
				</div>
			{/if}
		</div>

		<WorldMap {region} />
	</div>

	<!-- stats row -->
	<div
		class="grid grid-cols-2 gap-y-3 divide-white/10 rounded-md bg-card-bg p-3 sm:grid-cols-5 sm:gap-y-0 sm:divide-x sm:px-3.75"
	>
		<div class="flex flex-col items-center justify-center gap-0.5 px-2">
			<span class="text-center text-[13px] text-[#AAAAAA] sm:text-[14px]">Events Played</span>
			<span class="text-[18px] font-bold text-white">{timeline.length}</span>
		</div>
		<div class="flex flex-col items-center justify-center gap-0.5 px-2">
			<span class="text-center text-[13px] text-[#AAAAAA] sm:text-[14px]">Total Points</span>
			<span class="text-[18px] font-bold text-white">{points}</span>
		</div>
		<div class="flex flex-col items-center justify-center gap-0.5 px-2">
			<span class="text-center text-[13px] text-[#AAAAAA] sm:text-[14px]">AVG. Pts/Event</span>
			<span class="text-[18px] font-bold text-white">{avgGained}</span>
		</div>
		<div class="flex flex-col items-center justify-center gap-0.5 px-2">
			<span class="text-center text-[13px] text-[#AAAAAA] sm:text-[14px]">Best Event</span>
			<span class="text-[18px] font-bold text-white">+{bestGained}</span>
		</div>
		<div class="col-span-2 flex flex-col items-center justify-center gap-0.5 px-2 sm:col-span-1">
			<span class="text-center text-[13px] text-[#AAAAAA] sm:text-[14px]">Worst Event</span>
			<span class="text-[18px] font-bold text-white">+{worstGained}</span>
		</div>
	</div>

	<div class="border-t border-white/15"></div>

	<!-- chart -->
	{#if timeline.length === 0}
		<p class="py-8 text-center text-[16px] text-[#AAAAAA]">No event history available.</p>
	{:else}
		<PointsChart {timeline} {joinedAt} />

		{#if showEventList}
			<div class="my-2 border-t border-white/15"></div>
			<div class="flex flex-col gap-1.5 px-2 sm:px-6">
				{#each timeline as entry (`${entry.event_name}-${entry.event_date}`)}
					<div class="grid grid-cols-[1fr_auto_auto] items-center gap-3 sm:gap-5">
						<span class="truncate text-[15px] font-bold sm:text-[20px]">{entry.event_name}</span>
						<span class="text-right text-[15px] sm:text-[20px]">#{entry.rank}</span>
						<span class="text-right text-[13px] text-[#888888] sm:text-[16px]">
							{formatUtcTimestamp(entry.event_date, 'date')}
						</span>
					</div>
				{/each}
			</div>
		{/if}
	{/if}
</div>
<!-- end of markup -->
