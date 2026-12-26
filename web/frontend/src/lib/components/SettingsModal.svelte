<script>
	import { apiRequest } from '$lib/controllers/apiClient.js';
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';

	let bgmVol = $state(Math.round(SoundManager.getBgmVolume() * 100));
	let sfxVol = $state(Math.round(SoundManager.getEffectsVolume() * 100));
	let audioDisabled = $state(false);

	let passwordFormOpen = $state(false);
	let currentPassword = $state('');
	let newPassword = $state('');
	let confirmPassword = $state('');
	let passwordPending = $state(false);
	let settingsFeedback = $state('');
	let settingsError = $state(false);

	$effect(() => {
		if (sessionStore.settingsOpen) {
			audioDisabled = SoundManager.isDisabled();
			bgmVol = Math.round(SoundManager.getBgmVolume() * 100);
			sfxVol = Math.round(SoundManager.getEffectsVolume() * 100);
			settingsFeedback = '';
			settingsError = false;
		} else {
			passwordFormOpen = false;
			currentPassword = '';
			newPassword = '';
			confirmPassword = '';
		}
	});

	/** @param {SubmitEvent} e */
	async function submitPasswordChange(e) {
		e.preventDefault();
		if (passwordPending) return;
		settingsFeedback = '';
		settingsError = false;
		if (!currentPassword) {
			settingsError = true;
			settingsFeedback = 'Current password must be provided.';
			return;
		}
		if (newPassword.length < 8) {
			settingsError = true;
			settingsFeedback = 'Password must be at least 8 characters.';
			return;
		}
		if (newPassword !== confirmPassword) {
			settingsError = true;
			settingsFeedback = 'Passwords do not match.';
			return;
		}
		passwordPending = true;
		try {
			await apiRequest('/api/auth/update-password', {
				method: 'POST',
				body: { current_password: currentPassword, new_password: newPassword },
			});
			currentPassword = '';
			newPassword = '';
			confirmPassword = '';
			passwordFormOpen = false;
			if (sessionStore.settingsOpen) {
				settingsFeedback = 'Password updated successfully!';
			}
			SoundManager.play('success');
		} catch (err) {
			if (sessionStore.settingsOpen) {
				settingsError = true;
				settingsFeedback = err instanceof Error ? err.message : 'Failed to update password.';
			}
			SoundManager.play('error');
		} finally {
			passwordPending = false;
		}
	}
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
			class="mx-4 flex w-full max-w-xs flex-col gap-4 rounded-xl border border-white/20 bg-primary-bg p-5 text-white shadow-2xl"
		>
			<div class="flex items-center justify-between">
				<span class="text-sm font-bold">Settings</span>
				<button
					type="button"
					class="cursor-pointer text-sm font-bold text-white/60 hover:text-white"
					onclick={() => {
						SoundManager.play('button');
						sessionStore.settingsOpen = false;
					}}
				>
					✕
				</button>
			</div>

			{#if !audioDisabled}
				<div class="flex items-center gap-3">
					<img src="/icons/bgm.svg" alt="BGM" class="size-6" />
					<input
						type="range"
						min="0"
						max="100"
						bind:value={bgmVol}
						oninput={() => {
							SoundManager.setBgmVolume(bgmVol / 100, true);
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
			{/if}

			{#if sessionStore.userId}
				{#if !audioDisabled}
					<div class="h-px bg-white/20"></div>
				{/if}

				<button
					type="button"
					class="btn-a w-full text-sm"
					onclick={() => {
						passwordFormOpen = !passwordFormOpen;
						if (!passwordFormOpen) {
							currentPassword = '';
							newPassword = '';
							confirmPassword = '';
						}
						settingsFeedback = '';
						settingsError = false;
						SoundManager.play('button');
					}}
				>
					{passwordFormOpen ? 'Cancel Password Change' : 'Change Password'}
				</button>

				{#if passwordFormOpen}
					<form onsubmit={submitPasswordChange} class="flex flex-col gap-2">
						<input
							type="password"
							placeholder="Current password"
							bind:value={currentPassword}
							disabled={passwordPending}
							class="sf-input h-8 w-full"
						/>
						<input
							type="password"
							placeholder="New password (min 8 chars)"
							bind:value={newPassword}
							disabled={passwordPending}
							class="sf-input h-8 w-full"
						/>
						<input
							type="password"
							placeholder="Confirm new password"
							bind:value={confirmPassword}
							disabled={passwordPending}
							class="sf-input h-8 w-full"
						/>
						<button type="submit" disabled={passwordPending} class="btn-f w-full text-sm">
							{passwordPending ? 'Updating...' : 'Save Password'}
						</button>
					</form>
				{/if}

				{#if settingsFeedback}
					<p class="text-center text-xs {settingsError ? 'text-highlight' : 'text-gain'}">
						{settingsFeedback}
					</p>
				{/if}
			{/if}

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
