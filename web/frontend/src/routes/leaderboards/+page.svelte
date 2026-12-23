<script>
	import { goto } from '$app/navigation';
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
	let exportOpen = $state(false);
	/** @type {Record<string, boolean>} */
	let expandedFormer = $state({});

	$effect(() => {
		sessionStore.activeHelpKey = 'leaderboards';
		sessionStore.showRefreshButton = true;
		sessionStore.refreshHandler = async () => {
			/** @type {{ standings?: import('$lib/types.js').StandingEntry[] }} */
			const res = await apiRequest('/api/leaderboard');
			standings = res.standings || [];
		};
	});

	let rankedTeams = $derived.by(() => {
		const sorted = [...(standings || [])].sort((a, b) => b.total_points - a.total_points);
		return applyRanks(sorted);
	});

	/**
	 * @param {string} teamName
	 */
	function toggleFormer(teamName) {
		expandedFormer = {
			...expandedFormer,
			[teamName]: !expandedFormer[teamName],
		};
		SoundManager.play('button');
	}
</script>

<!-- markup -->
<div class="flex-1 overflow-y-auto px-4 sm:px-[50px] py-[15px]">
	<div class="max-w-[1100px] mx-auto flex flex-col items-center">
		<!-- header -->
		<div
			class="w-full flex flex-col md:grid md:grid-cols-3 items-center md:items-start gap-3 md:gap-5"
		>
			<h1
				class="order-first md:order-2 text-[36px] sm:text-[48px] md:text-[64px] font-bold text-center leading-none"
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
			class="h-[30px] flex items-center justify-center text-[14px] sm:text-[16px] font-bold"
			style="color: {sessionStore.statusCode === 1
				? '#00ff0d'
				: sessionStore.statusCode === 2
					? '#FFD700'
					: '#FFFFFF'};"
		>
			{sessionStore.statusMessage}
		</div>

		{#if rankedTeams.length > 0}
			<div class="w-full flex flex-col items-center gap-[20px]">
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

				<div class="w-full flex flex-col gap-[20px] pt-2">
					{#each rankedTeams as team (team.user_id || team.team_name)}
						{const rankColor = $derived(RANK_STYLES[team.rank] || '#FFFFFF')}
						{const players = $derived(team.players || [])}
						{const former = $derived(team.former_players || [])}

						<div
							class="bg-card-bg border-2 border-[#444444] rounded-[4px] p-3 sm:p-5 flex flex-col gap-[15px]"
						>
							<!-- owner + avatar row -->
							<div class="flex flex-col md:flex-row items-center justify-center gap-4 sm:gap-6">
								<img
									src={getAvatarUrl(team.user_id, sessionStore.avatarVersion)}
									alt={team.user_name}
									onerror={fallbackImg('/images/uni_placeholder.png')}
									class="w-[160px] h-[160px] sm:w-[250px] sm:h-[250px] object-cover border-[3px] border-white rounded-[5px] shrink-0"
								/>

								<div
									class="w-full md:w-[500px] max-w-full flex flex-col items-center justify-center gap-1.5 text-center"
								>
									<div
										class="text-[28px] sm:text-[46px] font-bold leading-tight truncate max-w-full"
										style="color: {rankColor}; {team.rank <= 3
											? `filter: drop-shadow(0 0 12px ${rankColor});`
											: ''}"
									>
										#{team.rank}
										{team.user_name}
									</div>
									<div class="text-[20px] sm:text-[28px] font-bold break-words max-w-full">
										{team.team_name}
									</div>
									<div class="text-[14px] sm:text-[16px] mt-1 sm:mt-2">
										Total Points: {team.total_points}
									</div>
								</div>
							</div>

							<!-- 5 player slots -->
							<div
								class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-[10px] px-2 sm:px-[25px]"
							>
								{#each Array(5) as _, i (i)}
									{const p = $derived(players[i])}
									<div class="flex flex-col items-center gap-[5px]">
										{#if p}
											<HoverImage
												src={getPlayerUrl(p.player_name)}
												alt={p.player_name}
												size={150}
												borderColor="#BBBBBB"
												borderWidth={2}
											/>
											<span class="text-[14px] sm:text-[16px] font-bold text-center">
												{p.player_name}
											</span>
											<span class="text-[13px] sm:text-[14px] font-bold text-center">
												{p.points}
											</span>
											<span class="text-[12px] sm:text-[14px] text-[#BBBBBB] text-center">
												{formatUtcTimestamp(p.joined_at, 'date')}
											</span>
										{:else}
											<div
												class="w-full max-w-[150px] aspect-square border-2 border-dashed border-[#555] bg-[#333] text-[#eee] flex items-center justify-center font-bold text-[20px]"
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
								<div class="flex flex-col items-center gap-3">
									<button
										type="button"
										class="btn-a px-4"
										onclick={() => toggleFormer(team.team_name)}
									>
										Former Players ({former.length})
									</button>

									{#if expandedFormer[team.team_name]}
										<div
											class="w-full px-2 sm:px-[80px] py-[10px] grid grid-cols-4 gap-y-[10px] gap-x-2 sm:gap-x-6 text-center"
										>
											<div class="text-[13px] sm:text-[16px] font-bold text-white">Player</div>
											<div class="text-[13px] sm:text-[16px] font-bold text-white">Points</div>
											<div class="text-[13px] sm:text-[16px] font-bold text-white">Joined At</div>
											<div class="text-[13px] sm:text-[16px] font-bold text-white">Left At</div>

											{#each former as fp (`${fp.player_name}-${fp.joined_at}`)}
												<div class="text-[12px] sm:text-[14px] text-[#BBBBBB] truncate">
													{fp.player_name}
												</div>
												<div class="text-[12px] sm:text-[14px] text-[#BBBBBB]">{fp.points}</div>
												<div class="text-[12px] sm:text-[14px] text-[#BBBBBB]">
													{formatUtcTimestamp(fp.joined_at, 'date')}
												</div>
												<div class="text-[12px] sm:text-[14px] text-[#BBBBBB]">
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
