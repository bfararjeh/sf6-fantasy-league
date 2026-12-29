<script>
	import {
		fallbackImg,
		formatEventTier,
		formatUtcTimestamp,
		isCapcomCupTier,
	} from '$lib/utils/misc.js';

	/**
	 * @type {{
	 *   events?: import('$lib/types.js').EventRow[],
	 *   filterMode?: 'all' | 'upcoming' | 'completed',
	 *   searchQuery?: string,
	 *   onOpenEvent: (ev: import('$lib/types.js').EventRow) => void,
	 * }}
	 */
	let { events = [], filterMode = 'all', searchQuery = '', onOpenEvent } = $props();

	let featuredEvent = $derived.by(() => {
		const incomplete = events.filter((e) => !e.complete);
		if (!incomplete.length) return null;
		const now = Date.now();
		const live = incomplete.find(
			(e) => new Date(e.start_weekend).getTime() <= now && new Date(e.end_date).getTime() >= now,
		);
		if (live) return live;
		const awaiting = incomplete.find((e) => new Date(e.end_date).getTime() < now);
		if (awaiting) return awaiting;
		const future = incomplete.find((e) => new Date(e.start_weekend).getTime() > now);
		return future || incomplete[0];
	});

	let nextUpId = $derived(featuredEvent?.id ?? null);
	let upcomingEvents = $derived(events.filter((e) => !e.complete));
	let remainingUpcoming = $derived(
		featuredEvent ? upcomingEvents.filter((e) => e.id !== featuredEvent.id) : upcomingEvents,
	);
	let completedEvents = $derived(
		events
			.filter((e) => e.complete)
			.sort((a, b) => new Date(b.start_weekend).getTime() - new Date(a.start_weekend).getTime()),
	);

	let filteredEvents = $derived.by(() => {
		const q = searchQuery.trim().toLowerCase();
		const pool =
			filterMode === 'upcoming'
				? upcomingEvents
				: filterMode === 'completed'
					? completedEvents
					: [...upcomingEvents, ...completedEvents];
		if (!q) return pool;
		return pool.filter((e) => (e.name || '').toLowerCase().includes(q));
	});

	/**
	 * @param {import('$lib/types.js').EventRow} ev
	 * @param {string | number | null} nextId
	 * @returns {{ label: string, cls: string } | null}
	 */
	function eventStatus(ev, nextId) {
		if (ev.complete) return null;
		const now = Date.now();
		const start = new Date(ev.start_weekend).getTime();
		const end = new Date(ev.end_date).getTime();
		if (start <= now && now <= end) return { label: 'Live!', cls: 'text-forfeit' };
		if (end < now) return { label: 'Awaiting Scores', cls: 'text-highlight' };
		if (ev.id === nextId) return { label: 'Next Up', cls: 'text-gain' };
		return null;
	}
</script>

{#snippet eventCardBody(/** @type {import('$lib/types.js').EventRow} */ ev)}
	{const status = $derived(eventStatus(ev, nextUpId))}
	<img
		src={ev.image_url}
		alt={ev.name}
		onerror={fallbackImg('/images/event_placeholder.png')}
		class="size-16 shrink-0 rounded-md bg-card-bg object-contain p-1.5 lg:size-20"
	/>
	<div class="min-w-0 flex-1">
		<p class="truncate text-sm font-bold lg:text-lg" title={ev.name}>
			{ev.name || 'Event'}
		</p>
		<p class="text-xs text-white/60 lg:text-sm">
			{formatUtcTimestamp(ev.start_weekend, 'monthDayYear')}
		</p>
		<div class="flex flex-wrap items-center gap-x-2 text-xs">
			<span class={isCapcomCupTier(ev.tier) ? 'font-bold text-rank-gold' : 'text-white/50'}>
				{formatEventTier(ev.tier)}
			</span>
			{#if status}
				<span class="font-bold {status.cls}">{status.label}</span>
			{/if}
		</div>
	</div>
	{#if ev.complete}
		<img src="/icons/chevron_right.svg" alt="" class="size-4 shrink-0 opacity-50" />
	{/if}
{/snippet}

{#snippet eventCard(/** @type {import('$lib/types.js').EventRow} */ ev)}
	{#if ev.complete}
		<button
			type="button"
			onclick={() => onOpenEvent(ev)}
			class="flex cursor-pointer items-center gap-4 rounded-lg border-2 border-transparent bg-tile-bg p-4 text-left transition-colors hover:border-white/30 hover:bg-base"
		>
			{@render eventCardBody(ev)}
		</button>
	{:else}
		<div class="flex items-center gap-4 rounded-lg bg-tile-bg p-4">
			{@render eventCardBody(ev)}
		</div>
	{/if}
{/snippet}

<!-- markup -->
{#if filterMode === 'all' && !searchQuery.trim()}
	{#if featuredEvent}
		{const featuredStatus = $derived(eventStatus(featuredEvent, nextUpId))}
		<section
			class="flex flex-col gap-4 rounded-lg bg-tile-bg p-4 sm:flex-row sm:items-center sm:justify-between lg:p-6"
		>
			<div class="flex min-w-0 items-center gap-4 lg:gap-6">
				<img
					src={featuredEvent.image_url}
					alt={featuredEvent.name}
					onerror={fallbackImg('/images/event_placeholder.png')}
					class="size-24 shrink-0 rounded-md bg-card-bg object-contain p-2 lg:size-32"
				/>
				<div class="flex min-w-0 flex-col gap-1">
					<h2 class="text-xl font-bold wrap-break-word lg:text-3xl">
						{featuredEvent.name || 'Event'}
					</h2>
					<p class="text-xs text-white/60 lg:text-sm">
						{formatUtcTimestamp(featuredEvent.start_weekend, 'monthDayYear')} -
						{formatUtcTimestamp(featuredEvent.end_date, 'monthDayYear')}
					</p>
					<p class="text-xs lg:text-sm">
						<span
							class={isCapcomCupTier(featuredEvent.tier)
								? 'font-bold text-rank-gold'
								: 'text-white/50'}
						>
							{formatEventTier(featuredEvent.tier)}
						</span>
					</p>
				</div>
			</div>

			{#if featuredStatus}
				<span class="shrink-0 text-sm font-bold lg:text-lg {featuredStatus.cls}">
					{featuredStatus.label}
				</span>
			{/if}
		</section>
	{/if}

	{#if remainingUpcoming.length > 0}
		<section class="flex flex-col gap-3">
			<h2 class="text-xl font-bold lg:text-2xl">Upcoming</h2>
			<div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:gap-4">
				{#each remainingUpcoming as ev (ev.id)}
					{@render eventCard(ev)}
				{/each}
			</div>
		</section>
	{/if}

	{#if completedEvents.length > 0}
		<section
			class="flex flex-col gap-3 {featuredEvent || remainingUpcoming.length > 0
				? 'border-t border-white/10 pt-6 lg:pt-8'
				: ''}"
		>
			<div class="flex items-center justify-between gap-4">
				<h2 class="text-xl font-bold lg:text-2xl">Completed</h2>
				<span class="text-xs text-white/50 tabular-nums lg:text-sm">
					{completedEvents.length}
					{completedEvents.length === 1 ? 'event' : 'events'}
				</span>
			</div>
			<div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:gap-4">
				{#each completedEvents as ev (ev.id)}
					{@render eventCard(ev)}
				{/each}
			</div>
		</section>
	{/if}
{:else if filteredEvents.length === 0}
	<section class="rounded-lg bg-tile-bg px-6 py-14 text-center text-sm text-white/50">
		No events found.
	</section>
{:else}
	<div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:gap-4">
		{#each filteredEvents as ev (ev.id)}
			{@render eventCard(ev)}
		{/each}
	</div>
{/if}
<!-- end of markup -->
