<script>
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';

	let bgmVol = $state(Math.round(SoundManager.getBgmVolume() * 100));
	let sfxVol = $state(Math.round(SoundManager.getEffectsVolume() * 100));

	$effect(() => {
		if (sessionStore.settingsOpen) {
			bgmVol = Math.round(SoundManager.getBgmVolume() * 100);
			sfxVol = Math.round(SoundManager.getEffectsVolume() * 100);
		}
	});
</script>

<!-- markup -->
{#if sessionStore.settingsOpen}
	<div
		class="fixed inset-0 z-50 flex items-center justify-center bg-black/60"
		role="dialog"
		aria-modal="true"
		tabindex="-1"
		onclick={(e) => {
			if (e.target === e.currentTarget) {
				SoundManager.play('button');
				sessionStore.settingsOpen = false;
			}
		}}
		onkeydown={(e) => {
			if (e.key === 'Escape') {
				SoundManager.play('button');
				sessionStore.settingsOpen = false;
			}
		}}
	>
		<div
			class="flex w-70 flex-col gap-5 rounded-lg border border-[#353f8f] bg-primary-bg p-5 text-white shadow-2xl"
		>
			<div class="flex items-center justify-between">
				<span class="text-[14px] font-bold">Settings</span>
				<button
					type="button"
					class="cursor-pointer text-[14px] font-bold text-[#AAAAAA] hover:text-white"
					onclick={() => {
						SoundManager.play('button');
						sessionStore.settingsOpen = false;
					}}
				>
					✕
				</button>
			</div>

			<div class="flex items-center gap-3">
				<img src="/icons/bgm.svg" alt="BGM" class="size-6" />
				<input
					type="range"
					min="0"
					max="100"
					bind:value={bgmVol}
					oninput={() => {
						SoundManager.setBgmVolume(bgmVol / 100);
						SoundManager.saveSettings();
					}}
					class="flex-1 cursor-pointer accent-btn-primary"
				/>
			</div>

			<div class="flex items-center gap-3">
				<img src="/icons/effects.svg" alt="Effects" class="size-6" />
				<input
					type="range"
					min="0"
					max="100"
					bind:value={sfxVol}
					oninput={() => {
						SoundManager.setEffectsVolume(sfxVol / 100);
						SoundManager.saveSettings();
					}}
					class="flex-1 cursor-pointer accent-btn-primary"
				/>
			</div>

			<div class="flex items-center justify-around pt-1">
				<a
					href="https://github.com/bfararjeh/sf6-fantasy-league/blob/main/README.md#faqs"
					target="_blank"
					rel="noreferrer"
					class="text-[14px] text-[#999999] underline hover:text-white"
				>
					FAQs
				</a>
				<button
					type="button"
					class="cursor-pointer bg-transparent text-[14px] text-[#999999] underline hover:text-white"
					onclick={() => {
						SoundManager.play('button');
						sessionStore.settingsOpen = false;
						sessionStore.creditsOpen = true;
					}}
				>
					Credits
				</button>
			</div>

			<div class="text-center text-[14px] text-[#999999]">
				Version {sessionStore.version}
			</div>
		</div>
	</div>
{/if}
<!-- end of markup -->
