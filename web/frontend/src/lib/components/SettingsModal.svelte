<script>
// @ts-nocheck
	import { sessionStore } from "$lib/controllers/session.svelte.js";
	import { SoundManager } from "$lib/controllers/soundManager.js";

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
		onclick={(e) => {
			if (e.target === e.currentTarget) {
				SoundManager.play("button");
				sessionStore.settingsOpen = false;
			}
		}}
	>
		<div class="bg-primary-bg border border-[#353f8f] rounded-[8px] w-[280px] p-5 shadow-2xl flex flex-col gap-5 text-white">
			<div class="flex items-center justify-between">
				<span class="text-[14px] font-bold">Settings</span>
				<button
					type="button"
					class="text-[#AAAAAA] hover:text-white text-[14px] font-bold cursor-pointer"
					onclick={() => {
						SoundManager.play("button");
						sessionStore.settingsOpen = false;
					}}
				>
					✕
				</button>
			</div>

			<div class="flex items-center gap-3">
				<img src="/icons/bgm.svg" alt="BGM" class="w-6 h-6" />
				<input
					type="range"
					min="0"
					max="100"
					bind:value={bgmVol}
					oninput={() => {
						SoundManager.setBgmVolume(bgmVol / 100);
						SoundManager.saveSettings();
					}}
					class="flex-1 accent-btn-primary cursor-pointer"
				/>
			</div>

			<div class="flex items-center gap-3">
				<img src="/icons/effects.svg" alt="Effects" class="w-6 h-6" />
				<input
					type="range"
					min="0"
					max="100"
					bind:value={sfxVol}
					oninput={() => {
						SoundManager.setEffectsVolume(sfxVol / 100);
						SoundManager.saveSettings();
					}}
					class="flex-1 accent-btn-primary cursor-pointer"
				/>
			</div>

			<div class="flex items-center justify-around pt-1">
				<a
					href="https://github.com/bfararjeh/sf6-fantasy-league/blob/main/README.md#faqs"
					target="_blank"
					rel="noreferrer"
					class="text-[#999999] hover:text-white text-[14px] underline"
				>
					FAQs
				</a>
				<button
					type="button"
					class="text-[#999999] hover:text-white text-[14px] underline cursor-pointer bg-transparent"
					onclick={() => {
						SoundManager.play("button");
						sessionStore.settingsOpen = false;
						sessionStore.creditsOpen = true;
					}}
				>
					Credits
				</button>
			</div>

			<div class="text-center text-[#999999] text-[14px]">
				Version {sessionStore.version}
			</div>
		</div>
	</div>
{/if}
<!-- end of markup -->
