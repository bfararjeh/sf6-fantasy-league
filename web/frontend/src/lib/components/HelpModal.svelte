<script>
// @ts-nocheck
	import { HELP_CONTENT } from "$lib/data/texts.js";
	import { sessionStore } from "$lib/controllers/session.svelte.js";
	import { SoundManager } from "$lib/controllers/soundManager.js";

	let help = $derived(HELP_CONTENT[sessionStore.activeHelpKey] || null);
	let isWide = $derived(
		sessionStore.activeHelpKey === "league" || sessionStore.activeHelpKey === "trades"
	);
</script>

<!-- markup -->
{#if sessionStore.helpOpen && help}
	<div
		class="fixed inset-0 z-50 flex items-center justify-center bg-black/60"
		role="dialog"
		aria-modal="true"
		onclick={(e) => {
			if (e.target === e.currentTarget) {
				SoundManager.play("button");
				sessionStore.helpOpen = false;
			}
		}}
		onkeydown={(e) => {
			if (e.key === "Escape") sessionStore.helpOpen = false;
		}}
	>
		<div
			class="bg-primary-bg border border-[#353f8f] rounded-[8px] px-6 py-4 shadow-2xl flex flex-col gap-3 max-h-[85vh] overflow-y-auto {isWide ? 'w-[800px]' : 'w-[600px]'} max-w-[92vw]"
		>
			<div class="flex items-center justify-between">
				<span class="w-8"></span>
				<h2 class="text-[24px] font-bold text-center">{help.title}</h2>
				<button
					type="button"
					class="text-[#AAAAAA] hover:text-white text-[18px] font-bold w-8 h-8 cursor-pointer"
					onclick={() => {
						SoundManager.play("button");
						sessionStore.helpOpen = false;
					}}
				>
					✕
				</button>
			</div>

			<div class="flex flex-col gap-3 items-center text-center text-[14px] leading-relaxed">
				{#each help.lines as line, idx}
					{#if sessionStore.activeHelpKey === "league" && idx === 2}
						<div class="flex flex-col sm:flex-row items-center gap-4 w-full">
							<p class="flex-1 text-center">{line}</p>
							<img
								src="/images/draft_example.png"
								alt="Draft example"
								class="max-w-[260px] max-h-[260px] object-contain shrink-0"
							/>
						</div>
					{:else if sessionStore.activeHelpKey === "trades" && idx === 1}
						<img
							src="/images/trade_example.png"
							alt="Trade example"
							class="max-w-[500px] max-h-[500px] object-contain my-1"
						/>
						<p>{line}</p>
					{:else}
						<p>{line}</p>
					{/if}
				{/each}
			</div>
		</div>
	</div>
{/if}
<!-- end of markup -->
