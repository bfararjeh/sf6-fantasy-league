<script>
	import { HELP_CONTENT } from '$lib/data/texts.js';
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';

	let help = $derived(
		sessionStore.activeHelpKey ? HELP_CONTENT[sessionStore.activeHelpKey] || null : null,
	);
	let isWide = $derived(
		sessionStore.activeHelpKey === 'league' || sessionStore.activeHelpKey === 'trades',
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
				SoundManager.play('button');
				sessionStore.helpOpen = false;
			}
		}}
		onkeydown={(e) => {
			if (e.key === 'Escape') sessionStore.helpOpen = false;
		}}
	>
		<div
			class="flex max-h-[85vh] flex-col gap-3 overflow-y-auto rounded-[8px] border border-[#353f8f] bg-primary-bg px-6 py-4 shadow-2xl {isWide
				? 'w-[800px]'
				: 'w-[600px]'} max-w-[92vw]"
		>
			<div class="flex items-center justify-between">
				<span class="w-8"></span>
				<h2 class="text-center text-[24px] font-bold">{help.title}</h2>
				<button
					type="button"
					class="h-8 w-8 cursor-pointer text-[18px] font-bold text-[#AAAAAA] hover:text-white"
					onclick={() => {
						SoundManager.play('button');
						sessionStore.helpOpen = false;
					}}
				>
					✕
				</button>
			</div>

			<div class="flex flex-col items-center gap-3 text-center text-[14px] leading-relaxed">
				{#each help.lines as line, idx (idx)}
					{#if sessionStore.activeHelpKey === 'league' && idx === 2}
						<div class="flex w-full flex-col items-center gap-4 sm:flex-row">
							<p class="flex-1 text-center">{line}</p>
							<img
								src="/images/draft_example.png"
								alt="Draft example"
								class="h-auto w-full max-w-[260px] shrink-0 object-contain"
							/>
						</div>
					{:else if sessionStore.activeHelpKey === 'trades' && idx === 1}
						<img
							src="/images/trade_example.png"
							alt="Trade example"
							class="my-1 h-auto w-full max-w-[500px] object-contain"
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
