<script>
// @ts-nocheck
	import { goto } from "$app/navigation";
	import HoverImage from "$lib/components/HoverImage.svelte";
	import { sessionStore } from "$lib/controllers/session.svelte.js";
	import { SoundManager } from "$lib/controllers/soundManager.js";
	import { getPlayerUrl } from "$lib/utils/misc.js";

	let { data } = $props();

	$effect(() => {
		sessionStore.activeHelpKey = "qualified";
		sessionStore.showRefreshButton = false;
		sessionStore.refreshHandler = null;
	});

	let slots = $derived.by(() => {
		const q = (data.players || []).filter((p) => p.qualified);
		const padded = [...q];
		while (padded.length < 48) {
			padded.push(null);
		}
		return padded.slice(0, 48);
	});
</script>

<!-- markup -->
<div class="flex-1 overflow-y-auto px-4 sm:px-[50px] py-[15px]">
	<div class="max-w-[1100px] mx-auto flex flex-col items-center gap-6 sm:gap-[50px] pb-8">
		<!-- header -->
		<div class="w-full flex flex-col md:grid md:grid-cols-3 items-center md:items-start gap-3 md:gap-5">
			<div class="hidden md:block"></div>
			<h1 class="text-[32px] sm:text-[48px] md:text-[64px] font-bold text-center leading-none whitespace-nowrap">
				Qualified Players
			</h1>
			<div class="flex justify-center md:justify-end md:pr-[10px]">
				<button
					type="button"
					class="btn-a"
					onclick={() => {
						SoundManager.play("loaded");
						goto("/events");
					}}
				>
					Events
				</button>
			</div>
		</div>

		<!-- 4-column 48-slot grid -->
		<div class="w-full grid grid-cols-2 md:grid-cols-4 gap-4 sm:gap-8 md:gap-[50px] justify-items-center">
			{#each slots as player, i (i)}
				<div class="w-full flex flex-col items-center gap-[10px]">
					{#if player}
						<HoverImage
							src={getPlayerUrl(player.name)}
							alt={player.name}
							size={200}
						/>
						<span class="text-[15px] sm:text-[20px] font-bold text-center">{player.name}</span>
					{:else}
						<div class="w-full max-w-[200px] aspect-square border-2 border-dashed border-[#555] bg-[#333] text-[#eee] flex items-center justify-center text-[24px] font-bold">
							?
						</div>
						<span class="text-[15px] sm:text-[20px]">&nbsp;</span>
					{/if}
				</div>
			{/each}
		</div>
	</div>
</div>
<!-- end of markup -->
