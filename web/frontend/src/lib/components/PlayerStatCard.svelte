<script>
// @ts-nocheck
	import HoverImage from "$lib/components/HoverImage.svelte";
	import PointsChart from "$lib/components/PointsChart.svelte";
	import WorldMap from "$lib/components/WorldMap.svelte";
	import { formatUtcTimestamp, getFlagUrl, getPlayerUrl } from "$lib/utils/misc.js";

	let {
		name = "-",
		region = "Unknown",
		points = 0,
		joinedAt = "",
		leftAt = null,
		showTenure = false,
		timeline = [],
		showEventList = false,
	} = $props();

	let bestGained = $derived(
		timeline.length ? Math.max(...timeline.map((e) => e.points_gained)) : 0
	);
	let worstGained = $derived(
		timeline.length ? Math.min(...timeline.map((e) => e.points_gained)) : 0
	);
	let avgGained = $derived(
		timeline.length ? Math.round((points / timeline.length) * 10) / 10 : 0
	);

	let joinedStr = $derived(joinedAt ? formatUtcTimestamp(joinedAt, "date") : "N/A");
	let leftStr = $derived(leftAt ? formatUtcTimestamp(leftAt, "date") : "Present");
</script>

<!-- markup -->
<div class="flex flex-col gap-5 w-full">
	<!-- top row: portrait + world map -->
	<div class="flex flex-col lg:flex-row items-center justify-center gap-6">
		<div class="flex flex-col items-center gap-2.5 shrink-0">
			<HoverImage
				src={getPlayerUrl(name)}
				alt={name}
				size={showTenure ? 180 : 160}
				borderColor="#FFFFFF"
				borderWidth={2}
			/>
			<div class="text-center leading-snug">
				<div class={showTenure ? "text-[20px] font-bold" : "text-[28px] font-bold"}>{name}</div>
				<div class="inline-flex items-center gap-1.5 text-[#BBBBBB] {showTenure ? 'text-[16px]' : 'text-[18px]'}">
					<span>{region}</span>
					<img
						src={getFlagUrl(region)}
						alt={region}
						onerror={(e) => {
							e.currentTarget.src = "/icons/flags/placeholder.png";
						}}
						class="w-[20px] h-[14px] object-contain"
					/>
				</div>
			</div>
			{#if showTenure}
				<div class="text-[14px] text-[#BBBBBB] text-center">
					{joinedStr} &nbsp;till&nbsp; {leftStr}
				</div>
			{/if}
		</div>

		<WorldMap {region} />
	</div>

	<!-- stats row -->
	<div class="bg-card-bg rounded-[6px] px-3 sm:px-[15px] py-[12px] grid grid-cols-2 sm:grid-cols-5 gap-y-3 sm:gap-y-0 sm:divide-x divide-white/10">
		<div class="flex flex-col items-center justify-center gap-0.5 px-2">
			<span class="text-[13px] sm:text-[14px] text-[#AAAAAA] text-center">Events Played</span>
			<span class="text-[18px] font-bold text-white">{timeline.length}</span>
		</div>
		<div class="flex flex-col items-center justify-center gap-0.5 px-2">
			<span class="text-[13px] sm:text-[14px] text-[#AAAAAA] text-center">Total Points</span>
			<span class="text-[18px] font-bold text-white">{points}</span>
		</div>
		<div class="flex flex-col items-center justify-center gap-0.5 px-2">
			<span class="text-[13px] sm:text-[14px] text-[#AAAAAA] text-center">AVG. Pts/Event</span>
			<span class="text-[18px] font-bold text-white">{avgGained}</span>
		</div>
		<div class="flex flex-col items-center justify-center gap-0.5 px-2">
			<span class="text-[13px] sm:text-[14px] text-[#AAAAAA] text-center">Best Event</span>
			<span class="text-[18px] font-bold text-white">+{bestGained}</span>
		</div>
		<div class="flex flex-col items-center justify-center gap-0.5 px-2 col-span-2 sm:col-span-1">
			<span class="text-[13px] sm:text-[14px] text-[#AAAAAA] text-center">Worst Event</span>
			<span class="text-[18px] font-bold text-white">+{worstGained}</span>
		</div>
	</div>

	<div class="border-t border-white/15"></div>

	<!-- chart -->
	{#if timeline.length === 0}
		<p class="text-center text-[#AAAAAA] text-[16px] py-8">No event history available.</p>
	{:else}
		<PointsChart {timeline} {joinedAt} />

		{#if showEventList}
			<div class="border-t border-white/15 my-2"></div>
			<div class="px-2 sm:px-6 flex flex-col gap-1.5">
				{#each timeline as entry}
					<div class="grid grid-cols-[1fr_auto_auto] items-center gap-3 sm:gap-5">
						<span class="text-[15px] sm:text-[20px] font-bold truncate">{entry.event_name}</span>
						<span class="text-[15px] sm:text-[20px] text-right">#{entry.rank}</span>
						<span class="text-[13px] sm:text-[16px] text-[#888888] text-right">
							{formatUtcTimestamp(entry.event_date, "date")}
						</span>
					</div>
				{/each}
			</div>
		{/if}
	{/if}
</div>
<!-- end of markup -->
