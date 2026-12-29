<script>
	import { untrack } from 'svelte';
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import SeasonDropdown from '$lib/components/SeasonDropdown.svelte';
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';
	import { toRoman } from '$lib/utils/misc.js';
	import EventDetail from './EventDetail.svelte';
	import EventSchedule from './EventSchedule.svelte';

	/** @type {{ data: import('./$types').PageData }} */
	let { data } = $props();

	const FILTER_MODES = /** @type {const} */ (['all', 'upcoming', 'completed']);
	/** @type {Record<'all' | 'upcoming' | 'completed', string>} */
	const FILTER_LABELS = { all: 'All', upcoming: 'Upcoming', completed: 'Completed' };

	let filterMode = $state(/** @type {'all' | 'upcoming' | 'completed'} */ ('all'));
	let searchQuery = $state('');
	let detailEvent = $state(/** @type {import('$lib/types.js').EventRow | null} */ (null));
	/**
	 * @type {Record<string, {
	 *   all?: import('$lib/types.js').EventStandingRow[],
	 *   me?: { league_id: string, league_name: string, scores: import('$lib/types.js').UserEventScoreRow[] | null, error?: string }[],
	 *   league?: Record<string, import('$lib/types.js').LeagueEventScoreEntry[] | null>,
	 * }>}
	 */
	let detailCache = $state({});

	let events = $derived(data.events || []);
	let selectedSeason = $derived(data.selectedSeason || sessionStore.season);
	let availableSeasons = $derived(
		data.availableSeasons?.length ? data.availableSeasons : sessionStore.availableSeasons,
	);
	let isArchivedSeason = $derived(selectedSeason !== sessionStore.season);
	let detailLeagues = $derived(
		sessionStore.leagues?.length ? sessionStore.leagues : data.leagues || [],
	);

	/** @param {number} season */
	async function switchSeason(season) {
		if (season === selectedSeason) return;
		SoundManager.play('loaded');
		detailEvent = null;
		detailCache = {};
		const target = season === sessionStore.season ? '/events' : `/events?season=${season}`;
		await goto(target, { invalidateAll: true });
	}

	/** @type {number | undefined} */
	let prevSeason = undefined;
	$effect(() => {
		const s = selectedSeason;
		if (prevSeason !== undefined && prevSeason !== s) {
			untrack(() => {
				if (!page.url.searchParams.get('event_id')) {
					detailEvent = null;
				}
				detailCache = {};
			});
		}
		prevSeason = s;
	});

	/** @type {string | null} */
	let lastEventIdParam = null;

	$effect(() => {
		if (!events.length) return;
		const rawEventId = page.url.searchParams.get('event_id');
		if (rawEventId && rawEventId !== lastEventIdParam) {
			lastEventIdParam = rawEventId;
			const matched = events.find((e) => String(e.id) === rawEventId);
			if (matched) {
				untrack(() => {
					detailEvent = matched;
				});
			}
		} else if (!rawEventId) {
			lastEventIdParam = null;
		}
	});
</script>

<!-- markup -->
<div class="mb-10 flex flex-col gap-6 p-4 lg:gap-8 lg:p-6">
	{#if !detailEvent}
		<header
			class="flex flex-col gap-4 border-b border-white/10 pb-6 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between lg:pb-8"
		>
			<h1 class="min-w-0 text-2xl font-bold wrap-break-word lg:text-4xl 2xl:text-5xl">
				CPT Season {toRoman(selectedSeason)}
			</h1>

			<div class="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
				{#if availableSeasons.length > 0}
					<SeasonDropdown
						seasons={availableSeasons}
						{selectedSeason}
						currentSeason={sessionStore.season}
						onSelect={switchSeason}
					/>
				{/if}

				{#if !data.loadError && events.length > 0}
					<input
						type="text"
						placeholder="Search events..."
						bind:value={searchQuery}
						class="w-full rounded-md border border-white/15 bg-card-bg px-3 py-2 text-sm text-white placeholder:text-white/40 focus:border-white/50 focus:outline-none sm:w-56 lg:w-64"
					/>

					<div class="flex w-fit shrink-0 rounded-md bg-card-bg p-1">
						{#each FILTER_MODES as mode (mode)}
							<button
								type="button"
								aria-pressed={filterMode === mode}
								onclick={() => {
									filterMode = mode;
									SoundManager.play('button');
								}}
								class="cursor-pointer rounded px-3 py-1 text-xs font-bold transition-colors lg:text-sm {filterMode ===
								mode
									? 'bg-btn-primary text-white'
									: 'text-white/60 hover:text-white'}"
							>
								{FILTER_LABELS[mode]}
							</button>
						{/each}
					</div>
				{/if}
			</div>
		</header>

		{#if data.loadError}
			<section
				class="flex flex-col items-center gap-4 rounded-lg bg-tile-bg px-6 py-12 text-center"
			>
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
		{:else if events.length === 0}
			<section
				class="flex flex-col items-center gap-4 rounded-lg bg-tile-bg px-6 py-14 text-center"
			>
				<img src="/images/logo.png" alt="No events" class="size-20 object-contain lg:size-24" />
				<p class="text-sm text-white/60 lg:text-lg">No events scheduled yet.</p>
			</section>
		{:else}
			<EventSchedule
				{events}
				{filterMode}
				{searchQuery}
				onOpenEvent={(ev) => {
					detailEvent = ev;
					SoundManager.play('loaded');
				}}
			/>
		{/if}
	{:else}
		<EventDetail
			event={detailEvent}
			leagues={detailLeagues}
			{isArchivedSeason}
			bind:detailCache
			onClose={() => (detailEvent = null)}
		/>
	{/if}
</div>
<!-- end of markup -->
