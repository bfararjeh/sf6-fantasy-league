<script>
// @ts-nocheck
	import { goto } from "$app/navigation";
	import HoverImage from "$lib/components/HoverImage.svelte";
	import PlayerStatCard from "$lib/components/PlayerStatCard.svelte";
	import Spinner from "$lib/components/Spinner.svelte";
	import { apiRequest } from "$lib/controllers/apiClient.js";
	import { sessionStore } from "$lib/controllers/session.svelte.js";
	import { SoundManager } from "$lib/controllers/soundManager.js";
	import { getFlagUrl, getPlayerUrl } from "$lib/utils/misc.js";

	let { data } = $props();

	const SORT_MODES = ["name", "region", "points"];
	const SORT_LABELS = {
		name: "Sort: Name",
		region: "Sort: Region",
		points: "Sort: Points",
	};

	let sortIdx = $state(0);
	let searchQuery = $state("");
	let selectedPlayer = $state(null);
	let timelineCache = $state({});
	let detailLoading = $state(false);
	let detailError = $state("");

	$effect(() => {
		sessionStore.activeHelpKey = "players";
		sessionStore.showRefreshButton = false;
		sessionStore.refreshHandler = null;
	});

	let currentSort = $derived(SORT_MODES[sortIdx]);

	let visiblePlayers = $derived.by(() => {
		const list = [...(data.players || [])];
		list.sort((a, b) => {
			if (currentSort === "name") {
				return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
			}
			if (currentSort === "region") {
				return (a.region || "").toLowerCase().localeCompare((b.region || "").toLowerCase());
			}
			return Number(b.cum_points || 0) - Number(a.cum_points || 0);
		});

		const q = searchQuery.trim().toLowerCase();
		if (!q) return list;
		return list.filter((p) => p.name.toLowerCase().includes(q));
	});

	function cycleSort() {
		sortIdx = (sortIdx + 1) % SORT_MODES.length;
		SoundManager.play("button");
	}

	async function openPlayerDetail(player) {
		selectedPlayer = player;
		detailError = "";
		const name = player.name;

		if (name in timelineCache) {
			SoundManager.play("button");
			return;
		}

		detailLoading = true;
		try {
			const res = await apiRequest(`/api/events/player-timeline/${encodeURIComponent(name)}`);
			timelineCache = {
				...timelineCache,
				[name]: res.timeline || [],
			};
			SoundManager.play("button");
		} catch (err) {
			detailError = `Failed to load history: ${err.message}`;
		} finally {
			detailLoading = false;
		}
	}

	let defaultJoined = $derived(`${2013 + (sessionStore.season || 13)}-03-01T00:00:00+00:00`);
</script>

<!-- markup -->
{#if !selectedPlayer}
	<div class="flex-1 overflow-y-auto px-4 sm:px-[50px] py-[15px]">
		<div class="max-w-[1100px] mx-auto flex flex-col items-center gap-6 sm:gap-[50px]">
			<!-- header + controls -->
			<div class="w-full flex flex-col items-center gap-[15px]">
				<div class="w-full flex flex-col md:grid md:grid-cols-3 items-center md:items-start gap-3 md:gap-5">
					<h1 class="order-first md:order-2 text-[36px] sm:text-[48px] md:text-[64px] font-bold text-center leading-none">
						Player Pool
					</h1>

					<div class="flex w-full justify-between md:contents">
						<div class="flex justify-start md:order-1">
							<button
								type="button"
								class="btn-a"
								onclick={() => {
									SoundManager.play("loaded");
									goto("/globals");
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
									SoundManager.play("loaded");
									goto("/leaderboards");
								}}
							>
								Leaderboards
							</button>
						</div>
					</div>
				</div>

				<div class="w-full flex flex-wrap items-center justify-center gap-[10px]">
					<button type="button" class="btn-a w-[110px]" onclick={cycleSort}>
						{SORT_LABELS[currentSort]}
					</button>
					<input
						type="text"
						placeholder="Search players..."
						bind:value={searchQuery}
						class="sf-input w-full max-w-[250px] h-[34px]"
					/>
				</div>
			</div>

			<!-- 5-column player grid -->
			<div class="w-full grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3 sm:gap-x-[18px] sm:gap-y-[24px] justify-items-center pb-8">
				{#each visiblePlayers as player (player.name)}
					<button
						type="button"
						class="w-full flex flex-col items-center gap-[10px] bg-transparent border-0 cursor-pointer p-0 text-white"
						onclick={() => openPlayerDetail(player)}
					>
						<HoverImage
							src={getPlayerUrl(player.name)}
							alt={player.name}
							size={160}
							borderColor="#BBBBBB"
							borderWidth={3}
						/>
						<div class="text-center leading-tight">
							<div class="text-[15px] sm:text-[20px] font-bold">{player.name}</div>
							<div class="inline-flex items-center gap-1.5 text-[12px] sm:text-[14px] text-[#BBBBBB]">
								<span>{player.region}</span>
								<img
									src={getFlagUrl(player.region)}
									alt={player.region}
									onerror={(e) => {
										e.currentTarget.src = "/icons/flags/placeholder.png";
									}}
									class="w-[18px] h-[12px] object-contain"
								/>
							</div>
						</div>
					</button>
				{/each}
			</div>
		</div>
	</div>
{:else}
	<!-- detail page -->
	<div class="flex-1 flex flex-col min-h-0">
		<div class="flex-1 overflow-y-auto px-4 sm:px-[50px] py-[15px]">
			<div class="max-w-[1000px] mx-auto px-0 sm:px-[60px] py-[10px] flex flex-col gap-[25px]">
				<div class="flex flex-col items-center gap-2">
					<h1 class="text-[36px] sm:text-[64px] font-bold text-center leading-none">Player Pool</h1>
					<p class="text-[14px] text-[#666666] text-center">
						Point breakdown and event history for {selectedPlayer.name}.
					</p>
				</div>

				{#if detailLoading}
					<div class="py-24 flex items-center justify-center">
						<Spinner size={48} />
					</div>
				{:else if detailError}
					<p class="text-center text-forfeit text-[14px] py-16">{detailError}</p>
				{:else}
					<PlayerStatCard
						name={selectedPlayer.name}
						region={selectedPlayer.region}
						points={selectedPlayer.cum_points ?? 0}
						joinedAt={defaultJoined}
						showTenure={false}
						timeline={timelineCache[selectedPlayer.name] || []}
						showEventList={true}
					/>
				{/if}
			</div>
		</div>

		<div class="py-4 flex items-center justify-center shrink-0">
			<button
				type="button"
				class="btn-e w-[100px]"
				onclick={() => {
					SoundManager.play("error");
					selectedPlayer = null;
				}}
			>
				Back
			</button>
		</div>
	</div>
{/if}
<!-- end of markup -->
