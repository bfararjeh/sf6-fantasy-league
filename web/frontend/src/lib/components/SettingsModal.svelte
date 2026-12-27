<script>
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';

	let bgmVol = $state(Math.round(SoundManager.getBgmVolume() * 100));
	let sfxVol = $state(Math.round(SoundManager.getEffectsVolume() * 100));
	let bgmPlaying = $state(false);
	let bgmDisabled = $state(false);

	$effect(() => {
		if (sessionStore.settingsOpen) {
			SoundManager.init();
			bgmDisabled = SoundManager.isBgmDisabled();
			bgmVol = Math.round(SoundManager.getBgmVolume() * 100);
			bgmPlaying = SoundManager.isBgmPlaying();
			sfxVol = Math.round(SoundManager.getEffectsVolume() * 100);
		}
	});
</script>

<!-- markup -->
<svelte:window
	onkeydown={(e) => {
		if (sessionStore.settingsOpen && e.key === 'Escape') {
			SoundManager.play('button');
			sessionStore.settingsOpen = false;
		}
	}}
/>

{#if sessionStore.settingsOpen}
	<div
		class="fixed inset-0 z-50 flex items-center justify-center"
		role="dialog"
		aria-modal="true"
		aria-label="Settings"
	>
		<button
			type="button"
			aria-label="Close settings"
			class="absolute inset-0 bg-black/60"
			onclick={() => {
				SoundManager.play('button');
				sessionStore.settingsOpen = false;
			}}
		></button>
		<div
			class="relative z-10 mx-4 flex w-full max-w-xs flex-col gap-4 rounded-xl border border-white/20 bg-primary-bg p-5 text-white shadow-2xl"
		>
			<div class="flex items-center justify-between">
				<span class="text-sm font-bold">Settings</span>
				<button
					type="button"
					aria-label="Close settings"
					class="flex size-7 cursor-pointer items-center justify-center rounded opacity-60 transition-opacity hover:opacity-100"
					onclick={() => {
						SoundManager.play('button');
						sessionStore.settingsOpen = false;
					}}
				>
					<img src="/icons/close.svg" alt="" class="size-4" />
				</button>
			</div>

			{#if !bgmDisabled}
				<div class="flex items-center gap-3">
					<button
						type="button"
						aria-label={bgmPlaying ? 'Pause music' : 'Play music'}
						title={bgmPlaying ? 'Pause music' : 'Play music'}
						class="flex size-6 shrink-0 cursor-pointer items-center justify-center"
						onclick={() => {
							bgmPlaying = SoundManager.toggleBgm();
							bgmVol = Math.round(SoundManager.getBgmVolume() * 100);
							SoundManager.saveSettings();
						}}
					>
						<img
							src="/icons/bgm.svg"
							alt=""
							class="size-6 transition-opacity {bgmPlaying ? '' : 'opacity-40'}"
						/>
					</button>
					<input
						type="range"
						min="0"
						max="100"
						bind:value={bgmVol}
						oninput={() => {
							SoundManager.setBgmVolume(bgmVol / 100, true);
							bgmPlaying = bgmVol > 0;
							SoundManager.saveSettings();
						}}
						class="flex-1 cursor-pointer accent-btn-primary"
					/>
				</div>
			{/if}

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
					onchange={() => SoundManager.play('button')}
					class="flex-1 cursor-pointer accent-btn-primary"
				/>
			</div>

			<div class="flex items-center justify-center pt-1">
				<button
					type="button"
					class="cursor-pointer text-sm text-white/60 underline hover:text-white"
					onclick={() => {
						SoundManager.play('button');
						sessionStore.settingsOpen = false;
						sessionStore.creditsOpen = true;
					}}
				>
					Credits
				</button>
			</div>

			<div class="text-center text-sm text-white/60">
				Version {sessionStore.version}
			</div>
		</div>
	</div>
{/if}
<!-- end of markup -->
