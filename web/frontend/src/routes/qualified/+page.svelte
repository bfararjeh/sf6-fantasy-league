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
<div class="flex-1 overflow-y-auto px-[50px] py-[15px]">
	<div class="max-w-[1100px] mx-auto flex flex-col items-center gap-[50px] pb-8">
		<!-- header -->
		<div class="w-full grid grid-cols-3 items-start gap-5">
			<div></div>
			<h1 class="text-[64px] font-bold text-center leading-none whitespace-nowrap">
				Qualified Players
			</h1>
			<div class="flex justify-end pr-[10px]">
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
		<div class="grid grid-cols-2 md:grid-cols-4 gap-[50px] justify-items-center">
			{#each slots as player, i (i)}
				<div class="flex flex-col items-center gap-[10px]">
					{#if player}
						<HoverImage
							src={getPlayerUrl(player.name)}
							alt={player.name}
							size={200}
						/>
						<span class="text-[20px] font-bold text-center">{player.name}</span>
					{:else}
						<div class="w-[200px] h-[200px] border-2 border-dashed border-[#555] bg-[#333] text-[#eee] flex items-center justify-center text-[24px] font-bold">
							?
						</div>
						<span class="text-[20px]">&nbsp;</span>
					{/if}
				</div>
			{/each}
		</div>
	</div>
</div>
<!-- end of markup -->
