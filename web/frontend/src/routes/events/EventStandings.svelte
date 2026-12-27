<script>
	import { fallbackImg, getPlayerUrl } from '$lib/utils/misc.js';

	/**
	 * @type {{
	 *   standings?: import('$lib/types.js').EventStandingRow[],
	 * }}
	 */
	let { standings = [] } = $props();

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
	 * @param {number} rank
	 * @returns {string}
	 */
	function ordinal(rank) {
		if (rank % 100 >= 11 && rank % 100 <= 13) return `${rank}th`;
		if (rank % 10 === 1) return `${rank}st`;
		if (rank % 10 === 2) return `${rank}nd`;
		if (rank % 10 === 3) return `${rank}rd`;
		return `${rank}th`;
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

	let sortedStandings = $derived([...standings].sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999)));
	let winners = $derived(sortedStandings.filter((s) => s.rank === 1));
	let topTwoToFour = $derived(sortedStandings.filter((s) => s.rank >= 2 && s.rank <= 4));
	let restGroups = $derived(groupByRank(sortedStandings.filter((s) => s.rank > 4)));
</script>

<!-- markup -->
{#if sortedStandings.length === 0}
	<section class="rounded-lg bg-tile-bg px-6 py-14 text-center text-sm text-white/50">
		No standings recorded for this event.
	</section>
{:else}
	{#if winners.length > 0}
		<section
			class="flex flex-wrap items-center justify-center gap-6 rounded-lg bg-tile-bg p-6 lg:p-8"
		>
			{#each winners as w (w.player)}
				<div class="flex flex-col items-center gap-2 text-center">
					<img
						src={getPlayerUrl(w.player)}
						alt={w.player}
						onerror={fallbackImg('/images/uni_placeholder.png')}
						class="glow-rank-gold size-28 shrink-0 rounded-md border-2 border-rank-gold object-cover lg:size-36"
					/>
					<p class="text-xl font-bold lg:text-3xl">{w.player}</p>
					<p class="text-sm font-bold text-gain tabular-nums lg:text-lg">+{w.points} pts</p>
				</div>
			{/each}
		</section>
	{/if}

	{#if topTwoToFour.length > 0}
		<div class="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:gap-4">
			{#each topTwoToFour as row (`${row.rank}-${row.player}`)}
				<div class="flex items-center gap-4 rounded-lg bg-tile-bg p-4 lg:p-5">
					<span
						class="w-8 shrink-0 text-center text-xl font-bold tabular-nums lg:text-2xl {rankColor(
							row.rank,
						)}"
					>
						#{row.rank}
					</span>
					<img
						src={getPlayerUrl(row.player)}
						alt={row.player}
						onerror={fallbackImg('/images/uni_placeholder.png')}
						class="size-14 shrink-0 rounded-md object-cover lg:size-18"
					/>
					<div class="min-w-0">
						<p class="truncate text-sm font-bold lg:text-lg" title={row.player}>
							{row.player}
						</p>
						<p class="text-xs font-bold text-gain tabular-nums lg:text-sm">+{row.points} pts</p>
					</div>
				</div>
			{/each}
		</div>
	{/if}

	{#if restGroups.length > 0}
		<div class="flex flex-col gap-4">
			{#each restGroups as [rank, players] (rank)}
				<section class="flex flex-col gap-3 rounded-lg bg-tile-bg p-4 lg:p-6">
					<div class="flex items-center justify-between gap-3">
						<h3 class="text-sm font-bold text-white/80 lg:text-lg">{ordinal(rank)} Place</h3>
						<span class="text-xs font-bold text-gain tabular-nums lg:text-sm">
							+{players[0]?.points ?? 0} pts
						</span>
					</div>
					<div
						class="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:gap-3 {players.length > 2
							? 'lg:grid-cols-4'
							: ''}"
					>
						{#each players as p (p.player)}
							<div class="flex items-center gap-3 rounded-md bg-card-bg p-2.5">
								<img
									src={getPlayerUrl(p.player)}
									alt={p.player}
									onerror={fallbackImg('/images/uni_placeholder.png')}
									class="size-10 shrink-0 rounded object-cover lg:size-12"
								/>
								<p class="min-w-0 truncate text-xs font-bold lg:text-sm" title={p.player}>
									{p.player}
								</p>
							</div>
						{/each}
					</div>
				</section>
			{/each}
		</div>
	{/if}
{/if}
<!-- end of markup -->
