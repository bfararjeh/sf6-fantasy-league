<script>
// @ts-nocheck
	import { goto } from "$app/navigation";
	import EmptyLogo from "$lib/components/EmptyLogo.svelte";
	import HoverImage from "$lib/components/HoverImage.svelte";
	import { sessionStore } from "$lib/controllers/session.svelte.js";
	import { SoundManager } from "$lib/controllers/soundManager.js";
	import { getAvatarUrl, getFlagUrl, getPlayerUrl } from "$lib/utils/misc.js";

	let { data } = $props();

	let showRegions = $state(false);
	let showMostPicked = $state(false);
	let showLeastPicked = $state(false);

	$effect(() => {
		sessionStore.activeHelpKey = "globals";
		sessionStore.showRefreshButton = false;
		sessionStore.refreshHandler = null;
	});

	let stats = $derived(data.globalStats?.[0] || null);
	let bestTeam = $derived(stats?.best_scoring_team || null);

	let regionsSorted = $derived.by(() => {
		const list = [...(stats?.players_by_region || [])];
		list.sort((a, b) => {
			const az = (a.total_points || 0) === 0;
			const bz = (b.total_points || 0) === 0;
			if (az !== bz) return az ? 1 : -1;
			if ((b.total_points || 0) !== (a.total_points || 0)) {
				return (b.total_points || 0) - (a.total_points || 0);
			}
			return (a.region || "").localeCompare(b.region || "");
		});
		return list;
	});

	function chunkFive(arr) {
		const chunks = [];
		for (let i = 0; i < arr.length; i += 5) {
			chunks.push(arr.slice(i, i + 5));
		}
		return chunks;
	}
</script>

<!-- markup -->
<div class="flex-1 overflow-y-auto px-4 sm:px-[50px] py-[15px]">
	<div class="max-w-[1100px] mx-auto flex flex-col items-center pb-8">
		<!-- header -->
		<div class="w-full flex flex-col md:grid md:grid-cols-3 items-center md:items-start gap-3 md:gap-5">
			<h1 class="order-first md:order-2 text-[36px] sm:text-[48px] md:text-[64px] font-bold text-center leading-none">
				Global Stats
			</h1>

			<div class="flex w-full justify-between md:contents">
				<div class="flex justify-start md:order-1">
					<button
						type="button"
						class="btn-a"
						onclick={() => {
							SoundManager.play("loaded");
							goto("/leaderboards");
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
							SoundManager.play("loaded");
							goto("/players");
						}}
					>
						Player Pool
					</button>
				</div>
			</div>
		</div>

		<p class="text-[#666666] italic text-center text-[13px] sm:text-[16px] mt-2 mb-6">
			Global stats are updated every 24 hours.
		</p>

		{#if stats}
			<div class="w-full flex flex-col items-center gap-[30px]">
				{#if bestTeam && Object.keys(bestTeam).length > 0}
					<div class="w-full flex flex-col items-center gap-[10px]">
						<h2 class="text-[24px] sm:text-[32px] font-bold text-center">Global Best Team:</h2>
						<div class="w-full max-w-[560px] border-2 border-[#555555] rounded-[4px] p-4 flex flex-col sm:flex-row items-center gap-[15px]">
							<img
								src={getAvatarUrl(bestTeam.user_id, sessionStore.avatarVersion)}
								alt={bestTeam.username}
								onerror={(e) => {
									e.currentTarget.src = "/images/uni_placeholder.png";
								}}
								class="w-[150px] h-[150px] sm:w-[200px] sm:h-[200px] object-cover border-[3px] border-white rounded-[5px] shrink-0"
							/>
							<div class="w-full sm:w-[300px] flex flex-col items-center justify-center gap-1.5 text-center">
								<div
									class="text-[30px] sm:text-[46px] font-bold text-[#FFD700] leading-tight break-words max-w-full"
									style="filter: drop-shadow(0 0 12px #FFD700);"
								>
									#1 {bestTeam.username}
								</div>
								<div class="text-[20px] sm:text-[28px] font-bold break-words max-w-full">{bestTeam.teamname}</div>
								<div class="text-[18px] sm:text-[24px] font-bold mt-1 sm:mt-2">{bestTeam.total_points}pts</div>
							</div>
						</div>
					</div>
				{/if}

				<!-- main stats grid -->
				<div class="grid grid-cols-2 gap-x-3 sm:gap-x-[20px] gap-y-[6px] text-[14px] sm:text-[16px]">
					<span class="font-bold text-right">Total Number of Managers:</span>
					<span class="text-left">{stats.managers_count ?? 0}</span>

					<span class="font-bold text-right">Total Number of Leagues:</span>
					<span class="text-left">{stats.leagues_count ?? 0}</span>

					<span class="font-bold text-right">Total Number of Trades:</span>
					<span class="text-left">{stats.trades_count ?? 0}</span>

					<span class="font-bold text-right">Unique Players Picked:</span>
					<span class="text-left">{stats.unique_players_picked ?? 0}</span>
				</div>

				<!-- Points by Region -->
				<div class="w-full flex flex-col gap-[25px]">
					<button
						type="button"
						class="btn-a w-full"
						onclick={() => {
							showRegions = !showRegions;
							SoundManager.play("button");
						}}
					>
						Points by Region
					</button>

					{#if showRegions}
						<div class="grid grid-cols-1 sm:grid-cols-3 gap-x-[20px] gap-y-[15px] px-[10px] py-[5px]">
							{#each regionsSorted as r}
								<div class="flex flex-col items-center gap-[5px] p-[5px]">
									<div class="flex items-center gap-[5px]">
										<span class="text-[20px] font-bold">{r.region || "Unknown"}</span>
										<img
											src={getFlagUrl(r.region)}
											alt={r.region}
											onerror={(e) => {
												e.currentTarget.src = "/icons/flags/placeholder.png";
											}}
											class="w-[24px] h-[18px] object-contain"
										/>
									</div>
									<span class="text-[16px] text-center">{r.total_points ?? 0} pts</span>
								</div>
							{/each}
						</div>
					{/if}
				</div>

				<!-- Most Picked Players -->
				<div class="w-full flex flex-col gap-[25px]">
					<button
						type="button"
						class="btn-a w-full"
						onclick={() => {
							showMostPicked = !showMostPicked;
							SoundManager.play("button");
						}}
					>
						Most Picked Players
					</button>

					{#if showMostPicked}
						<div class="flex flex-col gap-[15px] px-[10px] py-[5px]">
							{#each chunkFive(stats.most_picked_players || []) as batch}
								<div class="flex flex-wrap items-center justify-center gap-[20px]">
									{#each batch as player}
										<div class="flex flex-col items-center gap-[5px]">
											<HoverImage
												src={getPlayerUrl(player.player_name)}
												alt={player.player_name}
												size={160}
												borderColor="#BBBBBB"
												borderWidth={2}
											/>
											<span class="text-[20px] font-bold text-center">{player.player_name}</span>
											<span class="text-[20px] font-bold text-center">{player.pick_count}</span>
										</div>
									{/each}
								</div>
							{/each}
						</div>
					{/if}
				</div>

				<!-- Least Picked Players -->
				<div class="w-full flex flex-col gap-[25px]">
					<button
						type="button"
						class="btn-a w-full"
						onclick={() => {
							showLeastPicked = !showLeastPicked;
							SoundManager.play("button");
						}}
					>
						Least Picked Players
					</button>

					{#if showLeastPicked}
						<div class="flex flex-col gap-[15px] px-[10px] py-[5px]">
							{#each chunkFive(stats.least_picked_players || []) as batch}
								<div class="flex flex-wrap items-center justify-center gap-[20px]">
									{#each batch as player}
										<div class="flex flex-col items-center gap-[5px]">
											<HoverImage
												src={getPlayerUrl(player.player_name)}
												alt={player.player_name}
												size={160}
												borderColor="#BBBBBB"
												borderWidth={2}
											/>
											<span class="text-[20px] font-bold text-center">{player.player_name}</span>
											<span class="text-[20px] font-bold text-center">{player.pick_count}</span>
										</div>
									{/each}
								</div>
							{/each}
						</div>
					{/if}
				</div>
			</div>
		{:else}
			<div class="pt-20">
				<EmptyLogo />
			</div>
		{/if}
	</div>
</div>
<!-- end of markup -->
