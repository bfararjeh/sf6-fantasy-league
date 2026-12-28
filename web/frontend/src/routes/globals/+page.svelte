<script>
	import { invalidateAll } from '$app/navigation';
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';
	import { fallbackImg, getAvatarUrl, getFlagUrl, getPlayerUrl } from '$lib/utils/misc.js';

	/** @type {{ data: import('./$types').PageData }} */
	let { data } = $props();

	let showAllTeams = $state(false);
	let pickView = $state(/** @type {'most' | 'least'} */ ('most'));

	let stats = $derived(data.globalStats?.[0] || null);
	let bestTeam = $derived(
		stats?.best_scoring_team &&
			(stats.best_scoring_team.username || stats.best_scoring_team.teamname)
			? stats.best_scoring_team
			: null,
	);
	let leaderboard = $derived(data.leaderboard || { total_teams: 0, top_teams: [], my_ranks: [] });
	let hallOfFame = $derived(data.hallOfFame || []);
	let loadError = $derived(data.loadError || null);

	let leaderPoints = $derived(leaderboard.top_teams?.[0]?.total_points ?? 0);

	let topTeams = $derived((leaderboard.top_teams || []).slice(0, 20));
	let displayedTeams = $derived(showAllTeams ? topTeams : topTeams.slice(0, 10));

	let regionsSorted = $derived.by(() => {
		const list = [...(stats?.players_by_region || [])];
		list.sort((a, b) => {
			const az = (a.total_points || 0) === 0;
			const bz = (b.total_points || 0) === 0;
			if (az !== bz) return az ? 1 : -1;
			if ((b.total_points || 0) !== (a.total_points || 0)) {
				return (b.total_points || 0) - (a.total_points || 0);
			}
			return (a.region || '').localeCompare(b.region || '');
		});
		return list;
	});

	let mostPicked = $derived(stats?.most_picked_players || []);
	let leastPicked = $derived(stats?.least_picked_players || []);
	let activePicked = $derived(
		mostPicked.length && leastPicked.length
			? pickView === 'most'
				? mostPicked
				: leastPicked
			: mostPicked.length
				? mostPicked
				: leastPicked,
	);

	let hasAnyData = $derived(
		Boolean(
			stats || leaderboard.top_teams?.length || leaderboard.my_ranks?.length || hallOfFame.length,
		),
	);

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
</script>

<!-- markup -->
<div class="mb-10 flex flex-col gap-6 p-4 lg:gap-8 lg:p-6">
	<header class="border-b border-white/10 pb-6 lg:pb-8">
		<h1 class="min-w-0 text-2xl font-bold wrap-break-word lg:text-4xl 2xl:text-5xl">
			Global Stats
		</h1>
		<p class="mt-1 text-xs text-white/50 lg:text-sm">
			Season {sessionStore.season} - Updated every 24 hours
		</p>
	</header>

	{#if loadError}
		<section class="flex flex-col items-center gap-4 rounded-lg bg-tile-bg px-6 py-12 text-center">
			<p class="text-sm text-forfeit lg:text-lg">{loadError}</p>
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
	{:else if !hasAnyData}
		<section class="flex flex-col items-center gap-4 rounded-lg bg-tile-bg px-6 py-14 text-center">
			<img src="/images/logo.png" alt="No global stats" class="size-20 object-contain lg:size-24" />
			<p class="text-sm text-white/60 lg:text-lg">No global stats yet.</p>
		</section>
	{:else}
		{#if stats}
			<section
				class="grid grid-cols-2 gap-4 rounded-lg bg-tile-bg p-4 sm:grid-cols-4 sm:gap-0 sm:divide-x sm:divide-white/10 lg:p-5"
			>
				<div class="flex flex-col items-center gap-0.5 px-2 text-center">
					<span class="text-xs text-white/60 lg:text-sm">Managers</span>
					<span class="text-lg font-bold tabular-nums lg:text-2xl">
						{stats.managers_count ?? 0}
					</span>
				</div>
				<div class="flex flex-col items-center gap-0.5 px-2 text-center">
					<span class="text-xs text-white/60 lg:text-sm">Leagues</span>
					<span class="text-lg font-bold tabular-nums lg:text-2xl">
						{stats.leagues_count ?? 0}
					</span>
				</div>
				<div class="flex flex-col items-center gap-0.5 px-2 text-center">
					<span class="text-xs text-white/60 lg:text-sm">Trades</span>
					<span class="text-lg font-bold tabular-nums lg:text-2xl">
						{stats.trades_count ?? 0}
					</span>
				</div>
				<div class="flex flex-col items-center gap-0.5 px-2 text-center">
					<span class="text-xs text-white/60 lg:text-sm">Players Picked</span>
					<span class="text-lg font-bold tabular-nums lg:text-2xl">
						{stats.unique_players_picked ?? 0}
					</span>
				</div>
			</section>
		{/if}

		{#if bestTeam || leaderboard.my_ranks?.length}
			<div
				class="grid grid-cols-1 gap-6 lg:gap-8 {bestTeam && leaderboard.my_ranks?.length
					? 'lg:grid-cols-2'
					: ''}"
			>
				{#if bestTeam}
					<section class="flex flex-col gap-3 rounded-lg bg-tile-bg p-4 lg:p-6">
						<h2 class="text-lg font-bold lg:text-xl">Worldwide Leader</h2>
						<div
							class="flex flex-1 items-center justify-between gap-4 rounded-md bg-card-bg px-4 py-3"
						>
							<div class="flex min-w-0 items-center gap-4">
								<img
									src={getAvatarUrl(
										bestTeam.user_id,
										bestTeam.user_id === sessionStore.userId ? sessionStore.avatarVersion : 0,
									)}
									alt={bestTeam.username}
									onerror={fallbackImg('/images/uni_placeholder.png')}
									class="glow-rank-gold size-12 shrink-0 rounded-md border-2 border-rank-gold object-cover lg:size-14"
								/>
								<div class="min-w-0">
									<p class="truncate text-lg font-bold lg:text-2xl" title={bestTeam.teamname}>
										{bestTeam.teamname}
									</p>
									<p class="truncate text-xs text-white/60 lg:text-sm" title={bestTeam.username}>
										{bestTeam.username}
									</p>
								</div>
							</div>
							<p class="shrink-0 text-lg font-bold text-gain tabular-nums lg:text-2xl">
								{bestTeam.total_points} pts
							</p>
						</div>
					</section>
				{/if}

				{#if leaderboard.my_ranks?.length}
					<section class="flex flex-col gap-3 rounded-lg bg-tile-bg p-4 lg:p-6">
						<h2 class="text-lg font-bold lg:text-xl">Your Global Rank</h2>
						<div class="flex flex-1 flex-col gap-1.5">
							{#each leaderboard.my_ranks as r (r.team_id)}
								{#if r.league_id}
									<a
										href="/league?league_id={encodeURIComponent(r.league_id)}"
										onclick={() => SoundManager.play('loaded')}
										class="flex flex-1 items-center justify-between gap-3 rounded-md bg-card-bg px-4 py-3 transition-colors hover:bg-base"
									>
										<div class="flex min-w-0 items-center gap-3">
											<div class="shrink-0 text-center tabular-nums">
												<span class="text-sm font-bold lg:text-lg {rankColor(r.rank)}">
													#{r.rank}
												</span>
												<span class="text-xs text-white/40">/ {r.total_teams}</span>
											</div>
											<div class="min-w-0">
												<p class="truncate text-sm font-bold lg:text-lg" title={r.teamname}>
													{r.teamname}
												</p>
												<p class="truncate text-xs text-white/60">
													{r.league_name || 'League'}
												</p>
											</div>
										</div>
										<span class="shrink-0 text-sm font-bold text-gain tabular-nums lg:text-lg">
											{r.total_points} pts
										</span>
									</a>
								{:else}
									<div
										class="flex flex-1 items-center justify-between gap-3 rounded-md bg-card-bg px-4 py-3"
									>
										<div class="flex min-w-0 items-center gap-3">
											<div class="shrink-0 text-center tabular-nums">
												<span class="text-sm font-bold lg:text-lg {rankColor(r.rank)}">
													#{r.rank}
												</span>
												<span class="text-xs text-white/40">/ {r.total_teams}</span>
											</div>
											<div class="min-w-0">
												<p class="truncate text-sm font-bold lg:text-lg" title={r.teamname}>
													{r.teamname}
												</p>
												<p class="truncate text-xs text-white/60">
													{r.league_name || 'League'}
												</p>
											</div>
										</div>
										<span class="shrink-0 text-sm font-bold text-gain tabular-nums lg:text-lg">
											{r.total_points} pts
										</span>
									</div>
								{/if}
							{/each}
						</div>
					</section>
				{/if}
			</div>
		{/if}

		<!-- Global Leaderboard -->
		<section class="flex flex-col gap-3">
			<div class="flex items-center justify-between gap-4">
				<h2 class="text-xl font-bold lg:text-2xl">Global Leaderboard</h2>
				<span class="text-xs text-white/50 tabular-nums lg:text-sm">
					{leaderboard.total_teams} teams
				</span>
			</div>

			<div class="flex flex-col gap-1.5 rounded-lg bg-tile-bg p-3 lg:p-4">
				{#if displayedTeams.length === 0}
					<p class="py-8 text-center text-sm text-white/50">No teams ranked yet.</p>
				{:else}
					{#each displayedTeams as row (row.team_id)}
						{const isMe = $derived(
							Boolean(sessionStore.userId && row.user_id === sessionStore.userId),
						)}
						{const diff = $derived(row.total_points - leaderPoints)}
						<div
							class="flex items-center gap-3 rounded-md px-3 py-2.5 lg:gap-4 lg:px-4 {isMe
								? 'bg-base'
								: 'bg-card-bg'}"
						>
							<span
								class="w-9 shrink-0 text-center text-sm font-bold tabular-nums lg:w-10 lg:text-lg {rankColor(
									row.rank,
								)}"
							>
								#{row.rank}
							</span>
							<img
								src={getAvatarUrl(
									row.user_id,
									row.user_id === sessionStore.userId ? sessionStore.avatarVersion : 0,
								)}
								alt={row.username}
								onerror={fallbackImg('/images/uni_placeholder.png')}
								class="size-9 shrink-0 rounded-md object-cover lg:size-10 {row.rank === 1
									? 'border border-rank-gold'
									: ''}"
							/>
							<div class="min-w-0 flex-1">
								<p class="truncate text-sm font-bold lg:text-lg" title={row.teamname}>
									{row.teamname}
								</p>
								<p
									class="truncate text-xs text-white/60"
									title="{row.username}{row.league_name ? ` - ${row.league_name}` : ''}"
								>
									{row.username}{row.league_name ? ` - ${row.league_name}` : ''}
								</p>
							</div>
							<span
								class="hidden w-14 shrink-0 text-right text-xs text-white/50 tabular-nums sm:block lg:text-sm"
							>
								{row.rank === 1 ? '-' : diff}
							</span>
							<span
								class="w-18 shrink-0 text-right text-sm font-bold text-gain tabular-nums lg:w-22 lg:text-lg"
							>
								{row.total_points} pts
							</span>
						</div>
					{/each}

					{#if topTeams.length > 10}
						<div class="flex justify-center pt-2">
							<button
								type="button"
								onclick={() => {
									showAllTeams = !showAllTeams;
									SoundManager.play('button');
								}}
								class="flex cursor-pointer items-center gap-1.5 text-xs font-bold text-white/60 transition-colors hover:text-white lg:text-sm"
							>
								<span>
									{showAllTeams ? 'Show top 10' : `Show top ${topTeams.length}`}
								</span>
								<img
									src="/icons/chevron_right.svg"
									alt=""
									class="size-3.5 opacity-70 transition-transform {showAllTeams
										? '-rotate-90'
										: 'rotate-90'}"
								/>
							</button>
						</div>
					{/if}
				{/if}
			</div>
		</section>

		{#if mostPicked.length > 0 || leastPicked.length > 0}
			<section class="flex flex-col gap-4 border-t border-white/10 pt-6 lg:pt-8">
				<div class="flex flex-wrap items-center justify-between gap-3">
					<h2 class="text-xl font-bold lg:text-2xl">
						{mostPicked.length && leastPicked.length
							? 'Draft Picks'
							: mostPicked.length
								? 'Most Picked Players'
								: 'Least Picked Players'}
					</h2>

					{#if mostPicked.length > 0 && leastPicked.length > 0}
						<div class="flex shrink-0 rounded-md bg-card-bg p-1">
							<button
								type="button"
								aria-pressed={pickView === 'most'}
								onclick={() => {
									pickView = 'most';
									SoundManager.play('button');
								}}
								class="cursor-pointer rounded px-3 py-1 text-xs font-bold transition-colors lg:text-sm {pickView ===
								'most'
									? 'bg-btn-primary text-white'
									: 'text-white/60 hover:text-white'}"
							>
								Most Picked
							</button>
							<button
								type="button"
								aria-pressed={pickView === 'least'}
								onclick={() => {
									pickView = 'least';
									SoundManager.play('button');
								}}
								class="cursor-pointer rounded px-3 py-1 text-xs font-bold transition-colors lg:text-sm {pickView ===
								'least'
									? 'bg-btn-primary text-white'
									: 'text-white/60 hover:text-white'}"
							>
								Least Picked
							</button>
						</div>
					{/if}
				</div>

				<div class="grid grid-cols-2 gap-3 md:grid-cols-5 lg:gap-4">
					{#each activePicked as player, i (player.player_name)}
						<div
							class="flex-col items-center gap-2 rounded-lg bg-tile-bg p-2.5 text-center lg:p-3 {i >=
							4
								? 'hidden md:flex'
								: 'flex'}"
						>
							<img
								src={getPlayerUrl(player.player_name)}
								alt={player.player_name}
								onerror={fallbackImg('/images/uni_placeholder.png')}
								class="aspect-square w-full rounded-md object-cover"
							/>
							<div class="w-full">
								<p class="truncate text-xs font-bold lg:text-sm" title={player.player_name}>
									{player.player_name}
								</p>
								<p class="text-xs font-bold text-white/60 tabular-nums lg:text-sm">
									{player.pick_count}
									{player.pick_count === 1 ? 'pick' : 'picks'}
								</p>
							</div>
						</div>
					{/each}
				</div>
			</section>
		{/if}

		{#if regionsSorted.length > 0}
			<section class="flex flex-col gap-4 border-t border-white/10 pt-6 lg:pt-8">
				<h2 class="text-xl font-bold lg:text-2xl">Points by Region</h2>
				<div class="rounded-lg bg-tile-bg p-4 lg:p-6">
					<div class="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 lg:gap-3">
						{#each regionsSorted as r (r.region)}
							<div
								class="flex items-center justify-between gap-3 rounded-md bg-card-bg px-3.5 py-2.5"
							>
								<div class="flex min-w-0 items-center gap-2.5">
									<img
										src={getFlagUrl(r.region)}
										alt={r.region}
										onerror={fallbackImg('/icons/flags/placeholder.png')}
										class="h-4 w-6 shrink-0 object-contain"
									/>
									<span class="truncate text-sm font-bold">{r.region || 'Unknown'}</span>
								</div>
								<span
									class="shrink-0 text-sm font-bold tabular-nums {(r.total_points ?? 0) > 0
										? 'text-gain'
										: 'text-white/40'}"
								>
									{r.total_points ?? 0} pts
								</span>
							</div>
						{/each}
					</div>
				</div>
			</section>
		{/if}

		<!-- Hall of Fame -->
		<section class="flex flex-col gap-4 border-t border-white/10 pt-6 lg:pt-8">
			<h2 class="text-xl font-bold lg:text-2xl">Season Hall of Fame</h2>

			{#if hallOfFame.length > 0}
				<div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
					{#each hallOfFame as champ (champ.id)}
						<div class="flex flex-col gap-3 rounded-lg bg-tile-bg p-4 lg:p-6">
							<div class="flex items-center justify-between gap-3">
								<span class="text-xs font-bold text-rank-gold lg:text-sm">
									Season {champ.season}
								</span>
								<span class="text-sm font-bold text-gain tabular-nums lg:text-lg">
									{champ.total_points} pts
								</span>
							</div>

							<div class="min-w-0">
								<p class="truncate text-lg font-bold lg:text-xl" title={champ.teamname}>
									{champ.teamname}
								</p>
								<p class="truncate text-xs text-white/60 lg:text-sm">
									{champ.username}{champ.league_name ? ` - ${champ.league_name}` : ''}
								</p>
							</div>

							{#if champ.roster_snapshot?.length}
								<div class="flex flex-wrap gap-1.5 pt-1">
									{#each champ.roster_snapshot as p, i (`${p.player_name}-${p.active}-${i}`)}
										<span
											class="rounded-md bg-card-bg px-2.5 py-1 text-xs {p.active
												? 'font-bold text-white'
												: 'text-white/45'}"
										>
											{p.player_name} ({p.points})
										</span>
									{/each}
								</div>
							{/if}
						</div>
					{/each}
				</div>
			{:else}
				<div class="rounded-lg bg-tile-bg px-6 py-8 text-center text-sm text-white/50">
					No past seasons archived yet.
				</div>
			{/if}
		</section>
	{/if}
</div>
<!-- end of markup -->
