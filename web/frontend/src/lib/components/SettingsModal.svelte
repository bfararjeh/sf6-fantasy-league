<script>
	import { apiRequest } from '$lib/controllers/apiClient.js';
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';

	let bgmVol = $state(Math.round(SoundManager.getBgmVolume() * 100));
	let sfxVol = $state(Math.round(SoundManager.getEffectsVolume() * 100));

	let tradeEmailOptIn = $state(true);
	let prefsLoading = $state(false);
	let prefsSaving = $state(false);
	let passwordFormOpen = $state(false);
	let currentPassword = $state('');
	let newPassword = $state('');
	let confirmPassword = $state('');
	let passwordPending = $state(false);
	let settingsFeedback = $state('');
	let settingsError = $state(false);

	$effect(() => {
		if (sessionStore.settingsOpen) {
			bgmVol = Math.round(SoundManager.getBgmVolume() * 100);
			sfxVol = Math.round(SoundManager.getEffectsVolume() * 100);
			settingsFeedback = '';
			settingsError = false;
			if (!sessionStore.userId) return;
			let cancelled = false;
			prefsLoading = true;
			apiRequest('/api/auth/preferences')
				.then((res) => {
					if (!cancelled) {
						tradeEmailOptIn = res.trade_email_opt_in !== false;
					}
				})
				.catch(() => {})
				.finally(() => {
					if (!cancelled) prefsLoading = false;
				});
			return () => {
				cancelled = true;
			};
		} else {
			prefsLoading = false;
			passwordFormOpen = false;
			currentPassword = '';
			newPassword = '';
			confirmPassword = '';
		}
	});

	async function toggleTradeEmails() {
		if (prefsSaving || prefsLoading) return;
		const prevVal = tradeEmailOptIn;
		const nextVal = !prevVal;
		tradeEmailOptIn = nextVal;
		prefsSaving = true;
		settingsFeedback = '';
		settingsError = false;
		try {
			const res = await apiRequest('/api/auth/preferences', {
				method: 'PATCH',
				body: { trade_email_opt_in: nextVal },
			});
			tradeEmailOptIn = Boolean(res.trade_email_opt_in);
			SoundManager.play('button');
		} catch (err) {
			tradeEmailOptIn = prevVal;
			if (sessionStore.settingsOpen) {
				settingsError = true;
				settingsFeedback = err instanceof Error ? err.message : 'Failed to save preference.';
			}
		} finally {
			prefsSaving = false;
		}
	}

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
			class="flex w-80 max-w-[92vw] flex-col gap-4 rounded-lg border border-[#353f8f] bg-primary-bg p-5 text-white shadow-2xl"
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

			{#if sessionStore.userId}
				<div class="h-px bg-[#2A2F5A]"></div>

				<label class="flex cursor-pointer items-center justify-between gap-2 text-[13px]">
					<span>Trade Email Alerts</span>
					<input
						type="checkbox"
						checked={tradeEmailOptIn}
						disabled={prefsLoading || prefsSaving}
						onchange={toggleTradeEmails}
						class="size-4 cursor-pointer accent-btn-primary"
					/>
				</label>

				<button
					type="button"
					class="btn-a w-full text-[13px]"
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
						<button type="submit" disabled={passwordPending} class="btn-f w-full text-[13px]">
							{passwordPending ? 'Updating...' : 'Save Password'}
						</button>
					</form>
				{/if}

				{#if settingsFeedback}
					<p class="text-center text-[12px] {settingsError ? 'text-[#FFD700]' : 'text-[#4ade00]'}">
						{settingsFeedback}
					</p>
				{/if}
			{/if}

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
