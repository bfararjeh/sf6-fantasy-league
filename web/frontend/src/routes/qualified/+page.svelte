<script>
	import { goto, invalidateAll } from '$app/navigation';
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
		const targetCount = Math.max(48, q.length);
		/** @type {(import('$lib/types.js').PlayerRow | null)[]} */
		const padded = [...q];
		while (padded.length < targetCount) {
			padded.push(null);
		}
		return padded;
	});
</script>

<!-- markup -->
<div class="flex-1 overflow-y-auto px-4 py-3.75 sm:px-12.5">
	<div class="mx-auto flex max-w-275 flex-col items-center gap-6 pb-8 sm:gap-12.5">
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
			<div class="flex justify-center md:justify-end md:pr-2.5">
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
		{#if data.loadError}
			<div class="flex flex-col items-center gap-4 pt-20 text-center">
				<p class="max-w-120 text-[16px] text-[#FFD700]">{data.loadError}</p>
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
			<div
				class="grid w-full grid-cols-2 justify-items-center gap-4 sm:gap-8 md:grid-cols-4 md:gap-12.5"
			>
				{#each slots as player, i (i)}
					<div class="flex w-full flex-col items-center gap-2.5">
						{#if player}
							<HoverImage src={getPlayerUrl(player.name)} alt={player.name} size={200} />
							<span class="text-center text-[15px] font-bold sm:text-[20px]">{player.name}</span>
						{:else}
							<div
								class="flex aspect-square w-full max-w-50 items-center justify-center border-2 border-dashed border-[#555] bg-[#333] text-[24px] font-bold text-[#eee]"
							>
								?
							</div>
							<span class="text-[15px] sm:text-[20px]">&nbsp;</span>
						{/if}
					</div>
				{/each}
			</div>
		{/if}
	</div>
</div>
<!-- end of markup -->
