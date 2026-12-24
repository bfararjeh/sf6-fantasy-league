<script>
	import { untrack } from 'svelte';
	import { goto, invalidateAll } from '$app/navigation';
	import EmptyLogo from '$lib/components/EmptyLogo.svelte';
	import ExportLeagueModal from '$lib/components/ExportLeagueModal.svelte';
	import HoverImage from '$lib/components/HoverImage.svelte';
	import { apiRequest } from '$lib/controllers/apiClient.js';
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';
	import {
		applyRanks,
		fallbackImg,
		formatUtcTimestamp,
		getAvatarUrl,
		getPlayerUrl,
		RANK_STYLES,
	} from '$lib/utils/misc.js';

	/** @type {{ data: import('./$types').PageData }} */
	let { data } = $props();

	let standings = $derived(data.standings || []);
	let loadError = $derived(data.loadError || null);
	let exportOpen = $state(false);
	/** @type {Record<string, boolean>} */
	let expandedFormer = $state({});

	/** @type {string | null | undefined} */
	let prevLeagueId = undefined;
	$effect(() => {
		const lid = sessionStore.activeLeagueId;
		if (prevLeagueId !== undefined && prevLeagueId !== lid) {
			untrack(() => {
				exportOpen = false;
				expandedFormer = {};
			});
		}
		prevLeagueId = lid;
	});

	let leaderboardRefreshSeq = 0;

	$effect(() => {
		sessionStore.activeHelpKey = 'leaderboards';
		sessionStore.showRefreshButton = true;
		sessionStore.refreshHandler = async () => {
			const seq = ++leaderboardRefreshSeq;
			const reqLid = sessionStore.activeLeagueId ?? null;
			/** @type {{ standings?: import('$lib/types.js').StandingEntry[] }} */
			const res = await apiRequest('/api/leaderboard');
			if (seq !== leaderboardRefreshSeq || (reqLid && sessionStore.activeLeagueId !== reqLid)) {
				return;
			}
			loadError = null;
			standings = res.standings || [];
		};
	});

	let rankedTeams = $derived.by(() => {
		const sorted = [...(standings || [])].sort((a, b) => b.total_points - a.total_points);
		return applyRanks(sorted);
	});

	/**
	 * @param {string} teamKey
	 */
	function toggleFormer(teamKey) {
		expandedFormer = {
			...expandedFormer,
			[teamKey]: !expandedFormer[teamKey],
		};
		SoundManager.play('button');
	}
</script>

<!-- markup -->
<div class="flex-1 overflow-y-auto px-4 py-3.75 sm:px-12.5">
	<div class="mx-auto flex max-w-275 flex-col items-center">
		<!-- header -->
		<div
			class="flex w-full flex-col items-center gap-3 md:grid md:grid-cols-3 md:items-start md:gap-5"
		>
			<h1
				class="order-first text-center text-[36px] leading-none font-bold sm:text-[48px] md:order-2 md:text-[64px]"
			>
				Leaderboards
			</h1>

			<div class="flex w-full justify-between md:contents">
				<div class="flex justify-start md:order-1">
					<button
						type="button"
						class="btn-a"
						onclick={() => {
							SoundManager.play('loaded');
							goto('/globals');
						}}
					>
						Global Stats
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

		<!-- status label -->
		<div
			class="flex h-7.5 items-center justify-center text-[14px] font-bold sm:text-[16px]"
			style="color: {sessionStore.statusCode === 1
				? '#00ff0d'
				: sessionStore.statusCode === 2
					? '#FFD700'
					: '#FFFFFF'};"
		>
			{sessionStore.statusMessage}
		</div>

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
		{:else if rankedTeams.length > 0}
			<div class="flex w-full flex-col items-center gap-5">
				<button
					type="button"
					class="btn-a px-4"
					onclick={() => {
						SoundManager.play('button');
						exportOpen = true;
					}}
				>
					Export League
				</button>

				<div class="flex w-full flex-col gap-5 pt-2">
					{#each rankedTeams as team (team.user_id || team.team_name)}
						{const rankColor = $derived(RANK_STYLES[team.rank] || '#FFFFFF')}
						{const players = $derived(team.players || [])}
						{const former = $derived(team.former_players || [])}

						<div
							class="flex flex-col gap-3.75 rounded-sm border-2 border-[#444444] bg-card-bg p-3 sm:p-5"
						>
							<!-- owner + avatar row -->
							<div class="flex flex-col items-center justify-center gap-4 sm:gap-6 md:flex-row">
								<img
									src={getAvatarUrl(team.user_id, sessionStore.avatarVersion)}
									alt={team.user_name}
									onerror={fallbackImg('/images/uni_placeholder.png')}
									class="size-40 shrink-0 rounded-[5px] border-[3px] border-white object-cover sm:size-62.5"
								/>

								<div
									class="flex w-full max-w-full flex-col items-center justify-center gap-1.5 text-center md:w-125"
								>
									<div
										class="max-w-full truncate text-[28px] leading-tight font-bold sm:text-[46px]"
										style="color: {rankColor}; {team.rank <= 3
											? `filter: drop-shadow(0 0 12px ${rankColor});`
											: ''}"
									>
										#{team.rank}
										{team.user_name}
									</div>
									<div class="max-w-full text-[20px] font-bold wrap-break-word sm:text-[28px]">
										{team.team_name}
									</div>
									<div class="mt-1 text-[14px] sm:mt-2 sm:text-[16px]">
										Total Points: {team.total_points}
									</div>
								</div>
							</div>

							<!-- 5 player slots -->
							<div class="grid grid-cols-2 gap-2.5 px-2 sm:grid-cols-3 sm:px-6.25 md:grid-cols-5">
								{#each Array(5) as _, i (i)}
									{const p = $derived(players[i])}
									<div class="flex flex-col items-center gap-1.25">
										{#if p}
											<HoverImage
												src={getPlayerUrl(p.player_name)}
												alt={p.player_name}
												size={150}
												borderColor="#BBBBBB"
												borderWidth={2}
											/>
											<span class="text-center text-[14px] font-bold sm:text-[16px]">
												{p.player_name}
											</span>
											<span class="text-center text-[13px] font-bold sm:text-[14px]">
												{p.points}
											</span>
											<span class="text-center text-[12px] text-[#BBBBBB] sm:text-[14px]">
												{formatUtcTimestamp(p.joined_at, 'date')}
											</span>
										{:else}
											<div
												class="flex aspect-square w-full max-w-37.5 items-center justify-center border-2 border-dashed border-[#555] bg-[#333] text-[20px] font-bold text-[#eee]"
											>
												?
											</div>
											<span class="text-[16px] font-bold text-[#999]">-</span>
											<span class="text-[14px]">&nbsp;</span>
											<span class="text-[14px]">&nbsp;</span>
										{/if}
									</div>
								{/each}
							</div>

							<!-- former players collapsible -->
							{#if former.length > 0}
								{const formerKey = $derived(team.user_id || team.team_name)}
								<div class="flex flex-col items-center gap-3">
									<button type="button" class="btn-a px-4" onclick={() => toggleFormer(formerKey)}>
										Former Players ({former.length})
									</button>

									{#if expandedFormer[formerKey]}
										<div
											class="grid w-full grid-cols-4 gap-x-2 gap-y-2.5 px-2 py-2.5 text-center sm:gap-x-6 sm:px-20"
										>
											<div class="text-[13px] font-bold text-white sm:text-[16px]">Player</div>
											<div class="text-[13px] font-bold text-white sm:text-[16px]">Points</div>
											<div class="text-[13px] font-bold text-white sm:text-[16px]">Joined At</div>
											<div class="text-[13px] font-bold text-white sm:text-[16px]">Left At</div>

											{#each former as fp (`${fp.player_name}-${fp.joined_at}`)}
												<div class="truncate text-[12px] text-[#BBBBBB] sm:text-[14px]">
													{fp.player_name}
												</div>
												<div class="text-[12px] text-[#BBBBBB] sm:text-[14px]">{fp.points}</div>
												<div class="text-[12px] text-[#BBBBBB] sm:text-[14px]">
													{formatUtcTimestamp(fp.joined_at, 'date')}
												</div>
												<div class="text-[12px] text-[#BBBBBB] sm:text-[14px]">
													{formatUtcTimestamp(fp.left_at, 'date')}
												</div>
											{/each}
										</div>
									{/if}
								</div>
							{/if}
						</div>
					{/each}
				</div>
			</div>
		{:else}
			<div class="pt-20">
				<EmptyLogo />
			</div>
		{/if}
	</div>
</div>

<ExportLeagueModal open={exportOpen} {standings} onClose={() => (exportOpen = false)} />
<!-- end of markup -->
