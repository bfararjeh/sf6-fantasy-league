<script>
	import { goto } from '$app/navigation';
	import HoverImage from '$lib/components/HoverImage.svelte';
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';
	import { getPlayerUrl } from '$lib/utils/misc.js';

	/** @type {{ data: import('./$types').PageData }} */
	let { data } = $props();

	$effect(() => {
		sessionStore.activeHelpKey = 'qualified';
		sessionStore.showRefreshButton = false;
		sessionStore.refreshHandler = null;
	});

	let slots = $derived.by(() => {
		const q = (data.players || []).filter((p) => p.qualified);
		/** @type {(import('$lib/types.js').PlayerRow | null)[]} */
		const padded = [...q];
		while (padded.length < 48) {
			padded.push(null);
		}
		return padded.slice(0, 48);
	});
</script>

<!-- markup -->
<div class="flex-1 overflow-y-auto px-4 py-[15px] sm:px-[50px]">
	<div class="mx-auto flex max-w-[1100px] flex-col items-center gap-6 pb-8 sm:gap-[50px]">
		<!-- header -->
		<div
			class="flex w-full flex-col items-center gap-3 md:grid md:grid-cols-3 md:items-start md:gap-5"
		>
			<div class="hidden md:block"></div>
			<h1
				class="text-center text-[32px] leading-none font-bold whitespace-nowrap sm:text-[48px] md:text-[64px]"
			>
				Qualified Players
			</h1>
			<div class="flex justify-center md:justify-end md:pr-[10px]">
				<button
					type="button"
					class="btn-a"
					onclick={() => {
						SoundManager.play('loaded');
						goto('/events');
					}}
				>
					Events
				</button>
			</div>
		</div>

		<!-- 4-column 48-slot grid -->
		<div
			class="grid w-full grid-cols-2 justify-items-center gap-4 sm:gap-8 md:grid-cols-4 md:gap-[50px]"
		>
			{#each slots as player, i (i)}
				<div class="flex w-full flex-col items-center gap-[10px]">
					{#if player}
						<HoverImage src={getPlayerUrl(player.name)} alt={player.name} size={200} />
						<span class="text-center text-[15px] font-bold sm:text-[20px]">{player.name}</span>
					{:else}
						<div
							class="flex aspect-square w-full max-w-[200px] items-center justify-center border-2 border-dashed border-[#555] bg-[#333] text-[24px] font-bold text-[#eee]"
						>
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
