<script>
	import { CREDITS_BIOS } from '$lib/data/texts.js';
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';

	/** @type {'fararjeh' | 'nabil'} */
	let selected = $state('fararjeh');
</script>

<!-- markup -->
{#if sessionStore.creditsOpen}
	<div
		class="fixed inset-0 z-50 flex items-center justify-center bg-black/60"
		role="dialog"
		aria-modal="true"
		onclick={(e) => {
			if (e.target === e.currentTarget) {
				SoundManager.play('button');
				sessionStore.creditsOpen = false;
			}
		}}
	>
		<div
			class="flex max-h-[90dvh] min-h-0 w-[800px] max-w-[92vw] flex-col justify-between gap-5 overflow-y-auto rounded-[8px] border border-[#353f8f] bg-primary-bg px-4 py-[20px] shadow-2xl sm:min-h-[600px] sm:px-[30px]"
		>
			<div class="flex items-center justify-between">
				<span class="w-8"></span>
				<h2 class="text-center text-[28px] font-bold text-white">Credits</h2>
				<button
					type="button"
					class="h-8 w-8 cursor-pointer text-[18px] font-bold text-[#AAAAAA] hover:text-white"
					onclick={() => {
						SoundManager.play('button');
						sessionStore.creditsOpen = false;
					}}
				>
					✕
				</button>
			</div>

			<div class="flex flex-col items-center justify-center gap-4 sm:flex-row sm:gap-10">
				<button
					type="button"
					class="flex cursor-pointer flex-col items-center gap-1.5 bg-transparent"
					onclick={() => {
						selected = 'fararjeh';
						SoundManager.play('button');
					}}
				>
					<div class="p-3 sm:p-5">
						<img
							src="/images/fararjeh.png"
							alt="Fararjeh"
							class="h-[130px] w-[130px] object-contain transition-all sm:h-[180px] sm:w-[180px]"
							style={selected === 'fararjeh'
								? 'filter: drop-shadow(0 0 18px rgba(123, 156, 255, 0.86));'
								: ''}
						/>
					</div>
					<span class="text-[16px] text-[#aaa] sm:text-[18px]">Fararjeh - Developer</span>
				</button>

				<button
					type="button"
					class="flex cursor-pointer flex-col items-center gap-1.5 bg-transparent"
					onclick={() => {
						selected = 'nabil';
						SoundManager.play('button');
					}}
				>
					<div class="p-3 sm:p-5">
						<img
							src="/images/nabil.png"
							alt="Nabil"
							class="h-[130px] w-[130px] object-contain transition-all sm:h-[180px] sm:w-[180px]"
							style={selected === 'nabil'
								? 'filter: drop-shadow(0 0 18px rgba(123, 156, 255, 0.86));'
								: ''}
						/>
					</div>
					<span class="text-[16px] text-[#aaa] sm:text-[18px]">Nabil - Chief Creative Officer</span>
				</button>
			</div>

			<div class="flex flex-1 items-center justify-center px-4">
				<p class="text-center text-[14px] leading-relaxed text-white">
					{CREDITS_BIOS[selected]}
				</p>
			</div>
		</div>
	</div>
{/if}
<!-- end of markup -->
