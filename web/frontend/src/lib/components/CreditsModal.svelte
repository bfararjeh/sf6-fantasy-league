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
		tabindex="-1"
		onclick={(e) => {
			if (e.target === e.currentTarget) {
				SoundManager.play('button');
				sessionStore.creditsOpen = false;
			}
		}}
		onkeydown={(e) => {
			if (e.key === 'Escape') {
				SoundManager.play('button');
				sessionStore.creditsOpen = false;
			}
		}}
	>
		<div
			class="mx-4 flex max-h-screen w-full max-w-3xl flex-col justify-between gap-5 overflow-y-auto rounded-xl border border-white/20 bg-primary-bg p-6 text-white shadow-2xl"
		>
			<div class="flex items-center justify-between">
				<span class="w-8"></span>
				<h2 class="text-center text-3xl font-bold">Credits</h2>
				<button
					type="button"
					class="size-8 cursor-pointer text-lg font-bold text-white/60 hover:text-white"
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
					class="flex cursor-pointer flex-col items-center gap-2"
					onclick={() => {
						selected = 'fararjeh';
						SoundManager.play('button');
					}}
				>
					<div class="p-3 sm:p-5">
						<img
							src="/images/fararjeh.png"
							alt="Fararjeh"
							class="size-32 object-contain transition-all sm:size-44 {selected === 'fararjeh'
								? 'drop-shadow-lg drop-shadow-indigo-400'
								: ''}"
						/>
					</div>
					<span class="text-white/70 sm:text-lg">Fararjeh - Developer</span>
				</button>

				<button
					type="button"
					class="flex cursor-pointer flex-col items-center gap-2"
					onclick={() => {
						selected = 'nabil';
						SoundManager.play('button');
					}}
				>
					<div class="p-3 sm:p-5">
						<img
							src="/images/nabil.png"
							alt="Nabil"
							class="size-32 object-contain transition-all sm:size-44 {selected === 'nabil'
								? 'drop-shadow-lg drop-shadow-indigo-400'
								: ''}"
						/>
					</div>
					<span class="text-white/70 sm:text-lg">Nabil - Chief Creative Officer</span>
				</button>
			</div>

			<div class="flex flex-1 items-center justify-center px-4">
				<p class="text-center text-sm/relaxed">
					{CREDITS_BIOS[selected]}
				</p>
			</div>

			<div class="flex items-center justify-center pt-1">
				<button
					type="button"
					class="cursor-pointer text-sm text-white/60 underline hover:text-white"
					onclick={() => {
						SoundManager.play('button');
						sessionStore.creditsOpen = false;
						sessionStore.settingsOpen = true;
					}}
				>
					Back
				</button>
			</div>
		</div>
	</div>
{/if}
<!-- end of markup -->
