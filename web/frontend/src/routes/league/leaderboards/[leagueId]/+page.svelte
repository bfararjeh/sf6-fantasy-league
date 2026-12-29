<script>
	import { untrack } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import LeagueRaceChart from './LeagueRaceChart.svelte';
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';
	import {
		applyRanks,
		fallbackImg,
		formatUtcTimestamp,
		getAvatarUrl,
		getPlayerUrl,
	} from '$lib/utils/misc.js';

	/** @type {{ data: import('./$types').PageData }} */
	let { data } = $props();

	/** @type {Record<string, boolean>} */
	let expandedFormer = $state({});
	let standings = $derived(data.standings || []);
	let analytics = $derived(data.analytics || null);
	let loadError = $derived(data.loadError || null);
	let leagueId = $derived(data.leagueId);

	/** @type {string | null | undefined} */
	let prevLeagueId = undefined;
	$effect(() => {
		const lid = leagueId;
		if (prevLeagueId !== undefined && prevLeagueId !== lid) {
			untrack(() => {
				expandedFormer = {};
			});
		}
		prevLeagueId = lid;
	});

	let rankedTeams = $derived.by(() => {
		const sorted = [...(standings || [])].sort((a, b) => b.total_points - a.total_points);
		return applyRanks(sorted);
	});
	let leaderPoints = $derived(rankedTeams[0]?.total_points ?? 0);

	let scoredEventMvps = $derived((analytics?.event_mvps || []).filter((e) => e.points > 0));
	let activeTeamMvps = $derived(
		[...(analytics?.team_mvps || [])]
			.filter((t) => Boolean(t.mvp_player))
			.sort((a, b) => b.mvp_points - a.mvp_points),
	);
	let trades = $derived(analytics?.trade_value || []);
	let hasRace = $derived(
		(analytics?.league_race?.events?.length || 0) > 0 &&
			(analytics?.league_race?.teams?.length || 0) > 0,
	);
	let hasAnalytics = $derived(
		Boolean(hasRace || scoredEventMvps.length || activeTeamMvps.length || trades.length),
	);

	let isPostSeason = $derived(sessionStore.isPostSeason);
	let podiumTeams = $derived.by(() => {
		const top = rankedTeams.slice(0, 3);
		// Desktop podium ordering: #2 on left, #1 centered higher, #3 on right
		if (top.length === 3) return [top[1], top[0], top[2]];
		if (top.length === 2) return [top[1], top[0]];
		return top;
	});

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

	/** @param {string} teamKey */
	function toggleFormer(teamKey) {
		expandedFormer = {
			...expandedFormer,
			[teamKey]: !expandedFormer[teamKey],
		};
		SoundManager.play('button');
	}
</script>

<!-- markup -->
<div class="mb-10 flex flex-col gap-6 p-4 lg:gap-8 lg:p-6">
	<header
		class="flex flex-col gap-4 border-b border-white/10 pb-6 lg:flex-row lg:items-center lg:justify-between lg:pb-8"
	>
		<div class="min-w-0">
			<h1 class="text-2xl font-bold wrap-break-word lg:text-4xl 2xl:text-5xl">
				{rankedTeams[0]?.league_name || 'League Leaderboards'}
			</h1>
			{#if isPostSeason}
				<p class="mt-1 text-xs font-bold text-highlight lg:text-sm">
					Final Standings - Season {sessionStore.season}
				</p>
			{/if}
		</div>

		<a
			href="/league?league_id={encodeURIComponent(leagueId)}"
			onclick={() => SoundManager.play('loaded')}
			class="flex items-center gap-1.5 text-xs font-bold text-white/70 transition-colors hover:text-white lg:text-sm"
		>
			<img src="/icons/chevron_right.svg" alt="" class="size-4 rotate-180 opacity-70" />
			<span>Back to League</span>
		</a>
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
	{:else if rankedTeams.length === 0}
		<section class="flex flex-col items-center gap-4 rounded-lg bg-tile-bg px-6 py-14 text-center">
			<img src="/images/logo.png" alt="No standings" class="size-20 object-contain lg:size-24" />
			<p class="text-sm text-white/60 lg:text-lg">No standings yet.</p>
		</section>
	{:else}
		{#if isPostSeason && podiumTeams.length > 0}
			<section class="flex flex-col gap-5 rounded-lg bg-tile-bg p-5 lg:p-8">
				<h2 class="text-center text-xl font-bold text-highlight lg:text-3xl">Final Podium</h2>

				<div class="grid grid-cols-1 gap-4 lg:grid-cols-3 lg:items-end lg:gap-6">
					{#each podiumTeams as team (team.user_id || team.team_name)}
						{const isFirst = $derived(team.rank === 1)}
						{const isSecond = $derived(team.rank === 2)}
						<div
							class="flex flex-col items-center gap-3 rounded-lg bg-card-bg p-5 text-center {isFirst
								? 'order-1 border-2 border-rank-gold lg:order-0 lg:py-8'
								: isSecond
									? 'order-2 border border-rank-silver/40 lg:order-0 lg:py-6'
									: 'order-3 border border-rank-bronze/40 lg:order-0 lg:py-4'}"
						>
							<span
								class="text-sm font-bold uppercase tabular-nums lg:text-base {rankColor(team.rank)}"
							>
								{isFirst ? '#1 Champion' : `#${team.rank}`}
							</span>
							<img
								src={getAvatarUrl(
									team.user_id,
									team.user_id === sessionStore.userId ? sessionStore.avatarVersion : 0,
								)}
								alt={team.user_name}
								onerror={fallbackImg('/images/uni_placeholder.png')}
								class="rounded-md border-2 object-cover {isFirst
									? 'glow-rank-gold size-20 border-rank-gold lg:size-24'
									: 'size-16 border-white/30 lg:size-20'}"
							/>
							<div class="w-full min-w-0">
								<p class="truncate font-bold text-base lg:text-xl" title={team.team_name}>
									{team.team_name}
								</p>
								<p class="truncate text-xs text-white/60 lg:text-sm" title={team.user_name}>
									{team.user_name}
								</p>
							</div>
							<p class="text-lg font-bold text-gain tabular-nums lg:text-2xl">
								{team.total_points} pts
							</p>
						</div>
					{/each}
				</div>
			</section>
		{/if}

		<div class="flex flex-col gap-4 lg:gap-6">
			{#each rankedTeams as team (team.user_id || team.team_name)}
				{const players = $derived(team.players || [])}
				{const former = $derived(team.former_players || [])}
				{const diff = $derived(team.total_points - leaderPoints)}
				{const formerKey = $derived(team.user_id || team.team_name)}

				<section class="flex flex-col gap-4 rounded-lg bg-tile-bg p-4 lg:p-6">
					<div
						class="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4"
					>
						<div class="flex min-w-0 items-center gap-3 lg:gap-4">
							<span
								class="w-9 shrink-0 text-center text-xl font-bold tabular-nums lg:w-10 lg:text-2xl {rankColor(
									team.rank,
								)}"
							>
								#{team.rank}
							</span>
							<img
								src={getAvatarUrl(
									team.user_id,
									team.user_id === sessionStore.userId ? sessionStore.avatarVersion : 0,
								)}
								alt={team.user_name}
								onerror={fallbackImg('/images/uni_placeholder.png')}
								class="size-12 shrink-0 rounded-md border-2 object-cover lg:size-16 {team.rank === 1
									? 'border-rank-gold'
									: 'border-white/30'}"
							/>
							<div class="min-w-0">
								<h2 class="truncate text-lg font-bold lg:text-2xl" title={team.team_name}>
									{team.team_name}
								</h2>
								<p class="truncate text-xs text-white/60 lg:text-sm" title={team.user_name}>
									{team.user_name}
								</p>
							</div>
						</div>

						<div class="shrink-0 text-right">
							<p class="text-xl font-bold text-gain tabular-nums lg:text-2xl">
								{team.total_points} pts
							</p>
							{#if team.rank > 1}
								<p class="text-xs text-white/50 tabular-nums lg:text-sm">{diff}</p>
							{/if}
						</div>
					</div>

					<div class="flex flex-wrap justify-center gap-3 lg:grid lg:grid-cols-5 lg:gap-4">
						{#each Array(5) as _, i (i)}
							{const p = $derived(players[i])}
							{#if p}
								<div
									class="flex w-24 flex-col items-center gap-2 rounded-md bg-card-bg p-2.5 sm:w-28 lg:w-auto lg:p-3"
								>
									<img
										src={getPlayerUrl(p.player_name)}
										alt={p.player_name}
										onerror={fallbackImg('/images/uni_placeholder.png')}
										class="aspect-square w-full rounded object-cover"
									/>
									<div class="w-full text-center">
										<p class="truncate text-xs font-bold lg:text-sm" title={p.player_name}>
											{p.player_name}
										</p>
										<p class="text-xs font-bold text-gain tabular-nums lg:text-sm">
											{p.points ?? 0} pts
										</p>
										<p class="text-2xs text-white/40 lg:text-xs">
											{formatUtcTimestamp(p.joined_at, 'date')}
										</p>
									</div>
								</div>
							{:else}
								<div
									class="flex w-24 flex-col items-center justify-center rounded-md border border-dashed border-white/15 bg-card-bg/60 p-2.5 sm:w-28 lg:w-auto lg:p-3"
								>
									<span class="text-sm font-bold text-white/30">-</span>
								</div>
							{/if}
						{/each}
					</div>

					{#if former.length > 0}
						<div class="flex flex-col gap-3">
							<button
								type="button"
								aria-expanded={Boolean(expandedFormer[formerKey])}
								onclick={() => toggleFormer(formerKey)}
								class="flex w-fit cursor-pointer items-center gap-2 text-xs font-bold text-white/60 transition-colors hover:text-white lg:text-sm"
							>
								<span>Former players ({former.length})</span>
								<img
									src="/icons/chevron_right.svg"
									alt=""
									class="size-3.5 opacity-70 transition-transform {expandedFormer[formerKey]
										? '-rotate-90'
										: 'rotate-90'}"
								/>
							</button>

							{#if expandedFormer[formerKey]}
								<div class="flex flex-col gap-1.5 rounded-md bg-card-bg p-3">
									{#each former as fp (`${fp.player_name}-${fp.joined_at}-${fp.left_at || ''}`)}
										<div
											class="flex flex-wrap items-center justify-between gap-3 py-1.5 text-xs lg:text-sm"
										>
											<span class="font-bold text-white/85">{fp.player_name}</span>
											<div class="flex items-center gap-4 text-white/50 tabular-nums">
												<span>
													{formatUtcTimestamp(fp.joined_at, 'date')} -
													{formatUtcTimestamp(fp.left_at, 'date')}
												</span>
												<span class="font-bold text-gain">{fp.points ?? 0} pts</span>
											</div>
										</div>
									{/each}
								</div>
							{/if}
						</div>
					{/if}
				</section>
			{/each}
		</div>

		{#if hasAnalytics}
			<div class="flex flex-col gap-6 border-t border-white/10 pt-6 lg:gap-8 lg:pt-8">
				{#if hasRace && analytics}
					<div class="hidden lg:block">
						<LeagueRaceChart race={analytics.league_race} />
					</div>
				{/if}

				{#if scoredEventMvps.length > 0 || activeTeamMvps.length > 0}
					<div class="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:gap-8">
						{#if scoredEventMvps.length > 0}
							<section class="flex flex-col gap-3 rounded-lg bg-tile-bg p-4 lg:p-6">
								<h2 class="text-lg font-bold lg:text-xl">Event MVPs</h2>
								<div class="flex max-h-80 flex-col gap-1.5 overflow-y-auto pr-1">
									{#each scoredEventMvps as ev (ev.event_id)}
										<a
											href="/events?event_id={ev.event_id}"
											onclick={() => SoundManager.play('loaded')}
											class="flex items-center justify-between gap-3 rounded-md bg-card-bg px-3 py-2.5 transition-colors hover:bg-base"
										>
											<div class="min-w-0">
												<p class="truncate text-sm font-bold" title={ev.event_name}>
													{ev.event_name}
												</p>
												<p class="truncate text-xs text-white/60">
													{ev.mvp_manager_names?.join(', ') || ev.mvp_manager_name || '-'}
												</p>
											</div>
											<span class="shrink-0 text-sm font-bold text-gain tabular-nums">
												+{ev.points} pts
											</span>
										</a>
									{/each}
								</div>
							</section>
						{/if}

						{#if activeTeamMvps.length > 0}
							<section class="flex flex-col gap-3 rounded-lg bg-tile-bg p-4 lg:p-6">
								<h2 class="text-lg font-bold lg:text-xl">Team MVPs</h2>
								<div class="flex flex-col gap-1.5">
									{#each activeTeamMvps as mvp (mvp.user_id || mvp.team_name)}
										{const share = $derived(
											mvp.total_points > 0
												? Math.round((mvp.mvp_points / mvp.total_points) * 100)
												: 0,
										)}
										<div
											class="flex items-center justify-between gap-3 rounded-md bg-card-bg px-3 py-2.5"
										>
											<div class="flex min-w-0 items-center gap-3">
												<img
													src={getPlayerUrl(mvp.mvp_player)}
													alt={mvp.mvp_player || ''}
													onerror={fallbackImg('/images/uni_placeholder.png')}
													class="size-10 shrink-0 rounded object-cover"
												/>
												<div class="min-w-0">
													<p class="truncate text-sm font-bold" title={mvp.mvp_player || ''}>
														{mvp.mvp_player}
													</p>
													<p class="truncate text-xs text-white/60" title={mvp.team_name}>
														{mvp.team_name} ({mvp.manager_name})
													</p>
												</div>
											</div>
											<div class="shrink-0 text-right">
												<p class="text-sm font-bold text-gain tabular-nums">
													{mvp.mvp_points} pts
												</p>
												<p class="text-xs text-white/50 tabular-nums">{share}% of team</p>
											</div>
										</div>
									{/each}
								</div>
							</section>
						{/if}
					</div>
				{/if}

				{#if trades.length > 0}
					<section class="flex flex-col gap-3 rounded-lg bg-tile-bg p-4 lg:p-6">
						<h2 class="text-lg font-bold lg:text-xl">Trades</h2>
						<div class="flex flex-col gap-1.5">
							{#each trades as t (t.trade_id)}
								<div
									class="flex flex-col gap-1 rounded-md bg-card-bg px-3 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between sm:gap-4 lg:text-sm"
								>
									<div class="min-w-0">
										<p class="font-bold">
											{t.initiator_name} ({t.initiator_player}) - {t.receiver_name}
											{#if t.receiver_player}({t.receiver_player}){/if}
										</p>
										{#if t.note}
											<p class="text-xs text-white/60">{t.note}</p>
										{/if}
									</div>
									<span class="shrink-0 text-xs text-white/40 tabular-nums">
										{formatUtcTimestamp(t.completed_at, 'date')}
									</span>
								</div>
							{/each}
						</div>
					</section>
				{/if}
			</div>
		{/if}
	{/if}
</div>

<!-- end of markup -->
