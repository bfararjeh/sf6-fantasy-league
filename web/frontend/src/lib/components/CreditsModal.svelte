<script>
	import { CREDITS_BIOS } from '$lib/data/texts.js';
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';

	/** @type {'fararjeh' | 'nabil'} */
	let selected = $state('fararjeh');
</script>

<!-- markup -->
<svelte:window
	onkeydown={(e) => {
		if (sessionStore.creditsOpen && e.key === 'Escape') {
			SoundManager.play('button');
			sessionStore.creditsOpen = false;
		}
	}}
/>

{#if sessionStore.creditsOpen}
	<div
		class="fixed inset-0 z-50 flex items-center justify-center p-4"
		role="dialog"
		aria-modal="true"
		aria-label="Credits"
	>
		<button
			type="button"
			aria-label="Close credits"
			class="absolute inset-0 bg-black/60"
			onclick={() => {
				SoundManager.play('button');
				sessionStore.creditsOpen = false;
			}}
		></button>
		<div
			class="relative z-10 flex max-h-full w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-white/20 bg-primary-bg text-white shadow-2xl"
		>
			<div class="flex shrink-0 items-center justify-between px-5 pt-5 pb-3 sm:px-6 sm:pt-6">
				<span class="w-8"></span>
				<h2 class="text-center text-2xl font-bold sm:text-3xl">Credits</h2>
				<button
					type="button"
					aria-label="Close credits"
					class="flex size-8 cursor-pointer items-center justify-center rounded opacity-60 transition-opacity hover:opacity-100"
					onclick={() => {
						SoundManager.play('button');
						sessionStore.creditsOpen = false;
					}}
				>
					<img src="/icons/close.svg" alt="" class="size-5" />
				</button>
			</div>

			<div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-2 sm:gap-6 sm:px-6">
				<div class="grid grid-cols-2 gap-3 sm:gap-6">
					<button
						type="button"
						aria-pressed={selected === 'fararjeh'}
						class="flex cursor-pointer flex-col items-center gap-2 text-center"
						onclick={() => {
							selected = 'fararjeh';
							SoundManager.play('button');
						}}
					>
						<div
							class="flex aspect-square w-28 items-center justify-center rounded-lg border-2 p-2 transition-colors sm:w-40 {selected ===
							'fararjeh'
								? 'border-white bg-tile-bg shadow-lg shadow-indigo-400/35'
								: 'border-white/10 bg-card-bg opacity-65 hover:border-white/30 hover:opacity-100'}"
						>
							<img src="/images/fararjeh.png" alt="Fararjeh" class="size-full object-contain" />
						</div>
						<div>
							<p class="text-xs font-bold sm:text-lg">Fararjeh</p>
							<p class="text-2xs text-white/60 sm:text-xs">Developer</p>
						</div>
					</button>

					<button
						type="button"
						aria-pressed={selected === 'nabil'}
						class="flex cursor-pointer flex-col items-center gap-2 text-center"
						onclick={() => {
							selected = 'nabil';
							SoundManager.play('button');
						}}
					>
						<div
							class="flex aspect-square w-28 items-center justify-center rounded-lg border-2 p-2 transition-colors sm:w-40 {selected ===
							'nabil'
								? 'border-white bg-tile-bg shadow-lg shadow-indigo-400/35'
								: 'border-white/10 bg-card-bg opacity-65 hover:border-white/30 hover:opacity-100'}"
						>
							<img src="/images/nabil.png" alt="Nabil" class="size-full object-contain" />
						</div>
						<div>
							<p class="text-xs font-bold sm:text-lg">Nabil</p>
							<p class="text-2xs text-white/60 sm:text-xs">Chief Creative Officer</p>
						</div>
					</button>
				</div>

				<div class="flex min-h-24 items-center justify-center px-1 sm:min-h-28 sm:px-4">
					<p class="text-center text-xs/relaxed sm:text-sm/relaxed">
						{CREDITS_BIOS[selected]}
					</p>
				</div>
			</div>

			<div
				class="flex shrink-0 items-center justify-center border-t border-white/10 px-5 py-3.5 sm:px-6 sm:py-4"
			>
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
