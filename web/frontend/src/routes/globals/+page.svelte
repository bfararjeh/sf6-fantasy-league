<script>
	import { goto } from '$app/navigation';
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

	$effect(() => {
		sessionStore.activeHelpKey = 'globals';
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
<div class="flex-1 overflow-y-auto px-4 py-[15px] sm:px-[50px]">
	<div class="mx-auto flex max-w-[1100px] flex-col items-center pb-8">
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

		{#if stats}
			<div class="flex w-full flex-col items-center gap-[30px]">
				{#if bestTeam && Object.keys(bestTeam).length > 0}
					<div class="flex w-full flex-col items-center gap-[10px]">
						<h2 class="text-center text-[24px] font-bold sm:text-[32px]">Global Best Team:</h2>
						<div
							class="flex w-full max-w-[560px] flex-col items-center gap-[15px] rounded-[4px] border-2 border-[#555555] p-4 sm:flex-row"
						>
							<img
								src={getAvatarUrl(bestTeam.user_id, sessionStore.avatarVersion)}
								alt={bestTeam.username}
								onerror={fallbackImg('/images/uni_placeholder.png')}
								class="h-[150px] w-[150px] shrink-0 rounded-[5px] border-[3px] border-white object-cover sm:h-[200px] sm:w-[200px]"
							/>
							<div
								class="flex w-full flex-col items-center justify-center gap-1.5 text-center sm:w-[300px]"
							>
								<div
									class="max-w-full text-[30px] leading-tight font-bold break-words text-[#FFD700] sm:text-[46px]"
									style="filter: drop-shadow(0 0 12px #FFD700);"
								>
									#1 {bestTeam.username}
								</div>
								<div class="max-w-full text-[20px] font-bold break-words sm:text-[28px]">
									{bestTeam.teamname}
								</div>
								<div class="mt-1 text-[18px] font-bold sm:mt-2 sm:text-[24px]">
									{bestTeam.total_points}pts
								</div>
							</div>
						</div>
					</div>
				{/if}

				<!-- main stats grid -->
				<div
					class="grid grid-cols-2 gap-x-3 gap-y-[6px] text-[14px] sm:gap-x-[20px] sm:text-[16px]"
				>
					<span class="text-right font-bold">Total Number of Managers:</span>
					<span class="text-left">{stats.managers_count ?? 0}</span>

					<span class="text-right font-bold">Total Number of Leagues:</span>
					<span class="text-left">{stats.leagues_count ?? 0}</span>

					<span class="text-right font-bold">Total Number of Trades:</span>
					<span class="text-left">{stats.trades_count ?? 0}</span>

					<span class="text-right font-bold">Unique Players Picked:</span>
					<span class="text-left">{stats.unique_players_picked ?? 0}</span>
				</div>

				<!-- Points by Region -->
				<div class="flex w-full flex-col gap-[25px]">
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
						<div
							class="grid grid-cols-1 gap-x-[20px] gap-y-[15px] px-[10px] py-[5px] sm:grid-cols-3"
						>
							{#each regionsSorted as r (r.region)}
								<div class="flex flex-col items-center gap-[5px] p-[5px]">
									<div class="flex items-center gap-[5px]">
										<span class="text-[20px] font-bold">{r.region || 'Unknown'}</span>
										<img
											src={getFlagUrl(r.region)}
											alt={r.region}
											onerror={fallbackImg('/icons/flags/placeholder.png')}
											class="h-[18px] w-[24px] object-contain"
										/>
									</div>
									<span class="text-center text-[16px]">{r.total_points ?? 0} pts</span>
								</div>
							{/each}
						</div>
					{/if}
				</div>

				<!-- Most Picked Players -->
				<div class="flex w-full flex-col gap-[25px]">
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
						<div class="flex flex-col gap-[15px] px-[10px] py-[5px]">
							{#each chunkFive(stats.most_picked_players || []) as batch, bi (bi)}
								<div class="flex flex-wrap items-center justify-center gap-[20px]">
									{#each batch as player (player.player_name)}
										<div class="flex flex-col items-center gap-[5px]">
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
				<div class="flex w-full flex-col gap-[25px]">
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
						<div class="flex flex-col gap-[15px] px-[10px] py-[5px]">
							{#each chunkFive(stats.least_picked_players || []) as batch, bi (bi)}
								<div class="flex flex-wrap items-center justify-center gap-[20px]">
									{#each batch as player (player.player_name)}
										<div class="flex flex-col items-center gap-[5px]">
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
			</div>
		{:else}
			<div class="pt-20">
				<EmptyLogo />
			</div>
		{/if}
	</div>
</div>
<!-- end of markup -->
