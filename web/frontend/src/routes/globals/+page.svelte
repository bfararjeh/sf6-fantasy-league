<script>
	import { goto, invalidateAll } from '$app/navigation';
	import EmptyLogo from '$lib/components/EmptyLogo.svelte';
	import HoverImage from '$lib/components/HoverImage.svelte';
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';
	import { fallbackImg, getAvatarUrl, getFlagUrl, getPlayerUrl } from '$lib/utils/misc.js';

	/** @type {{ data: import('./$types').PageData }} */
	let { data } = $props();

	let showRegions = $state(false);
	let showMostPicked = $state(false);
	let showLeastPicked = $state(false);
	let showGlobalLeaderboard = $state(true);
	let showHallOfFame = $state(true);

	$effect(() => {
		sessionStore.activeHelpKey = 'globals';
		sessionStore.showRefreshButton = false;
		sessionStore.refreshHandler = null;
	});

	let stats = $derived(data.globalStats?.[0] || null);
	let bestTeam = $derived(stats?.best_scoring_team || null);
	let leaderboard = $derived(data.leaderboard || { total_teams: 0, top_teams: [], my_ranks: [] });
	let hallOfFame = $derived(data.hallOfFame || []);
	let loadError = $derived(data.loadError || null);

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

	/**
	 * @template T
	 * @param {T[]} arr
	 * @returns {T[][]}
	 */
	function chunkFive(arr) {
		/** @type {T[][]} */
		const chunks = [];
		for (let i = 0; i < arr.length; i += 5) {
			chunks.push(arr.slice(i, i + 5));
		}
		return chunks;
	}
</script>

<!-- markup -->
<div class="flex-1 overflow-y-auto px-4 py-3.75 sm:px-12.5">
	<div class="mx-auto flex max-w-275 flex-col items-center pb-8">
		<!-- header -->
		<div
			class="flex w-full flex-col items-center gap-3 md:grid md:grid-cols-3 md:items-start md:gap-5"
		>
			<h1
				class="order-first text-center text-[36px] leading-none font-bold sm:text-[48px] md:order-2 md:text-[64px]"
			>
				Global Stats
			</h1>

			<div class="flex w-full justify-between md:contents">
				<div class="flex justify-start md:order-1">
					<button
						type="button"
						class="btn-a"
						onclick={() => {
							SoundManager.play('loaded');
							goto('/leaderboards');
						}}
					>
						Leaderboards
					</button>
				</div>

				<div class="flex justify-end md:order-3">
					<button
						type="button"
						class="btn-a"
						onclick={() => {
							SoundManager.play('loaded');
							goto('/players');
						}}
					>
						Player Pool
					</button>
				</div>
			</div>
		</div>

		<p class="mt-2 mb-6 text-center text-[13px] text-[#666666] italic sm:text-[16px]">
			Global stats are updated every 24 hours.
		</p>

		{#if loadError}
			<div class="flex flex-col items-center gap-4 pt-20 text-center">
				<p class="max-w-120 text-[16px] text-[#FFD700]">{loadError}</p>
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
		{:else}
			<div class="flex w-full flex-col items-center gap-7.5">
				{#if stats && bestTeam && Object.keys(bestTeam).length > 0}
					<div class="flex w-full flex-col items-center gap-2.5">
						<h2 class="text-center text-[24px] font-bold sm:text-[32px]">Global Best Team:</h2>
						<div
							class="flex w-full max-w-140 flex-col items-center gap-3.75 rounded-sm border-2 border-[#555555] p-4 sm:flex-row"
						>
							<img
								src={getAvatarUrl(bestTeam.user_id, sessionStore.avatarVersion)}
								alt={bestTeam.username}
								onerror={fallbackImg('/images/uni_placeholder.png')}
								class="size-37.5 shrink-0 rounded-[5px] border-[3px] border-white object-cover sm:size-50"
							/>
							<div
								class="flex w-full flex-col items-center justify-center gap-1.5 text-center sm:w-75"
							>
								<div
									class="max-w-full text-3xl/tight font-bold wrap-break-word text-[#FFD700] sm:text-[46px]"
									style="filter: drop-shadow(0 0 12px #FFD700);"
								>
									#1 {bestTeam.username}
								</div>
								<div class="max-w-full text-[20px] font-bold wrap-break-word sm:text-[28px]">
									{bestTeam.teamname}
								</div>
								<div class="mt-1 text-[18px] font-bold sm:mt-2 sm:text-[24px]">
									{bestTeam.total_points}pts
								</div>
							</div>
						</div>
					</div>
				{/if}

				{#if stats}
					<!-- main stats grid -->
					<div class="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[14px] sm:gap-x-5 sm:text-[16px]">
						<span class="text-right font-bold">Total Number of Managers:</span>
						<span class="text-left">{stats.managers_count ?? 0}</span>

						<span class="text-right font-bold">Total Number of Leagues:</span>
						<span class="text-left">{stats.leagues_count ?? 0}</span>

						<span class="text-right font-bold">Total Number of Trades:</span>
						<span class="text-left">{stats.trades_count ?? 0}</span>

						<span class="text-right font-bold">Unique Players Picked:</span>
						<span class="text-left">{stats.unique_players_picked ?? 0}</span>
					</div>
				{/if}

				{#if leaderboard.my_ranks?.length}
					<div class="flex w-full max-w-170 flex-col gap-2">
						<h2 class="text-center text-[20px] font-bold sm:text-[24px]">Your Global Rank</h2>
						<div class="flex flex-wrap justify-center gap-3">
							{#each leaderboard.my_ranks as r (r.team_id)}
								<div
									class="flex flex-col items-center rounded-sm border border-[#444] bg-card-bg px-4 py-2 text-center"
								>
									<span class="text-[18px] font-bold text-[#FFD700]">
										#{r.rank} of {r.total_teams}
									</span>
									<span class="text-[14px] font-bold text-white">{r.teamname}</span>
									<span class="text-[12px] text-[#AAAAAA]">
										{r.league_name || 'League'} • {r.total_points} pts
									</span>
								</div>
							{/each}
						</div>
					</div>
				{/if}

				<!-- Global Leaderboard Top 50 -->
				<div class="flex w-full flex-col gap-4">
					<button
						type="button"
						class="btn-a w-full"
						onclick={() => {
							showGlobalLeaderboard = !showGlobalLeaderboard;
							SoundManager.play('button');
						}}
					>
						Global Leaderboard ({leaderboard.total_teams} teams)
					</button>

					{#if showGlobalLeaderboard}
						{#if leaderboard.top_teams?.length}
							<div class="overflow-x-auto rounded-sm border-2 border-[#444]">
								<table class="w-full min-w-135 border-collapse text-left">
									<thead class="border-b-2 border-[#444] bg-card-bg text-[14px] font-bold">
										<tr>
											<th class="px-3 py-2">#</th>
											<th class="px-3 py-2">Manager</th>
											<th class="px-3 py-2">Team</th>
											<th class="px-3 py-2">League</th>
											<th class="px-3 py-2 text-right">Points</th>
										</tr>
									</thead>
									<tbody>
										{#each leaderboard.top_teams as row (row.team_id)}
											<tr class="border-b border-[#222] text-[14px]">
												<td class="px-3 py-2 font-bold text-[#FFD700]">#{row.rank}</td>
												<td class="px-3 py-2">
													<div class="flex items-center gap-2">
														<img
															src={getAvatarUrl(row.user_id, sessionStore.avatarVersion)}
															alt={row.username}
															onerror={fallbackImg('/images/uni_placeholder.png')}
															class="size-7 rounded-sm object-cover"
														/>
														<span>{row.username}</span>
													</div>
												</td>
												<td class="px-3 py-2 font-medium text-white">{row.teamname}</td>
												<td class="px-3 py-2 text-[#AAAAAA]">{row.league_name || '-'}</td>
												<td class="px-3 py-2 text-right font-bold text-gain">
													{row.total_points} pts
												</td>
											</tr>
										{/each}
									</tbody>
								</table>
							</div>
						{:else}
							<p class="text-center text-[14px] text-[#888888]">No teams ranked yet.</p>
						{/if}
					{/if}
				</div>

				<!-- Season Hall of Fame -->
				<div class="flex w-full flex-col gap-4">
					<button
						type="button"
						class="btn-a w-full"
						onclick={() => {
							showHallOfFame = !showHallOfFame;
							SoundManager.play('button');
						}}
					>
						Season Hall of Fame
					</button>

					{#if showHallOfFame}
						{#if hallOfFame.length > 0}
							<div class="grid grid-cols-1 gap-4 md:grid-cols-2">
								{#each hallOfFame as champ (champ.id)}
									<div
										class="flex flex-col gap-2 rounded-sm border-2 border-[#8c7322] bg-card-bg p-4"
									>
										<div class="flex items-center justify-between">
											<span class="text-[14px] font-bold text-[#FFD700]">
												Season {champ.season} Champion
											</span>
											<span class="text-[14px] font-bold text-gain">{champ.total_points} pts</span>
										</div>
										<div class="text-[20px] font-bold text-white">
											#1 {champ.username} — {champ.teamname}
										</div>
										{#if champ.league_name}
											<div class="text-[12px] text-[#AAAAAA]">League: {champ.league_name}</div>
										{/if}
										{#if champ.roster_snapshot?.length}
											<div class="flex flex-wrap gap-1.5 pt-1">
												{#each champ.roster_snapshot as p, i (`${p.player_name}-${p.active}-${i}`)}
													<span
														class="rounded-sm border border-[#333] bg-[#0d122d] px-2 py-0.5 text-[11px] {p.active
															? 'text-white'
															: 'text-[#888888]'}"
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
							<p class="text-center text-[14px] text-[#888888]">
								No past seasons archived yet — Season {sessionStore.season} champion will be inducted
								here!
							</p>
						{/if}
					{/if}
				</div>

				{#if stats}
					<!-- Points by Region -->
					<div class="flex w-full flex-col gap-6.25">
						<button
							type="button"
							class="btn-a w-full"
							onclick={() => {
								showRegions = !showRegions;
								SoundManager.play('button');
							}}
						>
							Points by Region
						</button>

						{#if showRegions}
							<div class="grid grid-cols-1 gap-x-5 gap-y-3.75 px-2.5 py-1.25 sm:grid-cols-3">
								{#each regionsSorted as r (r.region)}
									<div class="flex flex-col items-center gap-1.25 p-1.25">
										<div class="flex items-center gap-1.25">
											<span class="text-[20px] font-bold">{r.region || 'Unknown'}</span>
											<img
												src={getFlagUrl(r.region)}
												alt={r.region}
												onerror={fallbackImg('/icons/flags/placeholder.png')}
												class="h-4.5 w-6 object-contain"
											/>
										</div>
										<span class="text-center text-[16px]">{r.total_points ?? 0} pts</span>
									</div>
								{/each}
							</div>
						{/if}
					</div>

					<!-- Most Picked Players -->
					<div class="flex w-full flex-col gap-6.25">
						<button
							type="button"
							class="btn-a w-full"
							onclick={() => {
								showMostPicked = !showMostPicked;
								SoundManager.play('button');
							}}
						>
							Most Picked Players
						</button>

						{#if showMostPicked}
							<div class="flex flex-col gap-3.75 px-2.5 py-1.25">
								{#each chunkFive(stats.most_picked_players || []) as batch, bi (bi)}
									<div class="flex flex-wrap items-center justify-center gap-5">
										{#each batch as player (player.player_name)}
											<div class="flex flex-col items-center gap-1.25">
												<HoverImage
													src={getPlayerUrl(player.player_name)}
													alt={player.player_name}
													size={160}
													borderColor="#BBBBBB"
													borderWidth={2}
												/>
												<span class="text-center text-[20px] font-bold">{player.player_name}</span>
												<span class="text-center text-[20px] font-bold">{player.pick_count}</span>
											</div>
										{/each}
									</div>
								{/each}
							</div>
						{/if}
					</div>

					<!-- Least Picked Players -->
					<div class="flex w-full flex-col gap-6.25">
						<button
							type="button"
							class="btn-a w-full"
							onclick={() => {
								showLeastPicked = !showLeastPicked;
								SoundManager.play('button');
							}}
						>
							Least Picked Players
						</button>

						{#if showLeastPicked}
							<div class="flex flex-col gap-3.75 px-2.5 py-1.25">
								{#each chunkFive(stats.least_picked_players || []) as batch, bi (bi)}
									<div class="flex flex-wrap items-center justify-center gap-5">
										{#each batch as player (player.player_name)}
											<div class="flex flex-col items-center gap-1.25">
												<HoverImage
													src={getPlayerUrl(player.player_name)}
													alt={player.player_name}
													size={160}
													borderColor="#BBBBBB"
													borderWidth={2}
												/>
												<span class="text-center text-[20px] font-bold">{player.player_name}</span>
												<span class="text-center text-[20px] font-bold">{player.pick_count}</span>
											</div>
										{/each}
									</div>
								{/each}
							</div>
						{/if}
					</div>
				{:else if !leaderboard.top_teams?.length && !leaderboard.my_ranks?.length && !hallOfFame.length}
					<div class="pt-6">
						<EmptyLogo />
					</div>
				{/if}
			</div>
		{/if}
	</div>
</div>
<!-- end of markup -->
