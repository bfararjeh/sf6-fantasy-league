<script>
	import ConfirmModal from '$lib/components/ConfirmModal.svelte';
	import EmptyLogo from '$lib/components/EmptyLogo.svelte';
	import { HOME_YAP } from '$lib/data/texts.js';
	import { apiRequest } from '$lib/controllers/apiClient.js';
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';
	import { fallbackImg, getAvatarUrl } from '$lib/utils/misc.js';

	/** @type {HTMLInputElement | null} */
	let fileInput = $state(null);
	let uploading = $state(false);
	let modalOpen = $state(false);
	let modalMessage = $state('');

	$effect(() => {
		sessionStore.activeHelpKey = 'home';
		sessionStore.showRefreshButton = false;
		sessionStore.refreshHandler = null;
	});

	let welcomeFontSize = $derived.by(() => {
		const text = `Welcome back, ${sessionStore.user || ''}.`;
		const maxW = 850;
		const est = Math.floor((maxW / Math.max(text.length, 1)) * 1.65);
		return Math.max(24, Math.min(60, est));
	});

	/**
	 * @param {Event & { currentTarget: HTMLInputElement }} e
	 */
	async function onFileSelected(e) {
		const file = e.currentTarget.files?.[0];
		e.currentTarget.value = '';
		if (!file || sessionStore.systemState?.blocking) return;

		uploading = true;
		const formData = new FormData();
		formData.append('avatar', file);

		try {
			await apiRequest('/api/auth/avatar', {
				method: 'POST',
				body: formData,
				isFormData: true,
			});
			sessionStore.bumpAvatarVersion();
			modalMessage = 'Avatar updated successfuly!';
			modalOpen = true;
			SoundManager.play('success');
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			modalMessage = `Avatar updated failed: ${msg}`;
			modalOpen = true;
			SoundManager.play('error');
		} finally {
			uploading = false;
		}
	}
</script>

<!-- markup -->
{#if sessionStore.systemState?.blocking}
	<div class="flex flex-1 items-center justify-center px-[25px]">
		<EmptyLogo />
	</div>
{:else}
	<div
		class="flex flex-1 flex-col justify-between overflow-y-auto px-4 py-4 sm:px-[25px] sm:py-[25px]"
	>
		<!-- top row -->
		<div class="flex flex-col items-center gap-6 md:flex-row md:gap-8">
			<div class="flex shrink-0 flex-col items-center gap-3">
				<img
					src={getAvatarUrl(sessionStore.userId, sessionStore.avatarVersion)}
					alt={sessionStore.user}
					onerror={fallbackImg('/images/uni_placeholder.png')}
					class="h-[170px] w-[170px] rounded-[5px] border-[5px] border-white object-cover sm:h-[250px] sm:w-[250px]"
				/>

				<input
					bind:this={fileInput}
					type="file"
					accept=".png,.jpg,.jpeg,.webp,.bmp"
					class="hidden"
					onchange={onFileSelected}
				/>

				<button
					type="button"
					disabled={uploading}
					class="btn-a px-4"
					onclick={() => {
						SoundManager.play('prompt');
						fileInput?.click();
					}}
				>
					{uploading ? 'Uploading...' : 'Change Avatar'}
				</button>
			</div>

			<div class="flex w-full min-w-0 flex-1 flex-col items-center justify-center gap-4 sm:gap-5">
				<h1
					class="max-w-full text-center text-[28px] leading-tight font-bold break-words sm:text-[44px] md:text-[56px]"
					style="font-size: clamp(26px, 5vw, {welcomeFontSize}px);"
				>
					Welcome back, {sessionStore.user || ''}.
				</h1>
				<p class="text-center text-[12px] break-all text-white/90 select-text sm:text-[14px]">
					User ID: {sessionStore.userId}
				</p>
			</div>
		</div>

		<!-- home yap -->
		<div
			class="mx-auto flex max-w-[1050px] flex-1 flex-col items-center justify-center gap-4 px-2 py-6 sm:px-[50px]"
		>
			{#each HOME_YAP as paragraph, i (i)}
				<p class="text-center text-[14px] leading-relaxed select-text sm:text-[16px]">
					{paragraph}
				</p>
			{/each}
		</div>
	</div>
{/if}

<ConfirmModal
	open={modalOpen}
	title="Change Avatar"
	message={modalMessage}
	confirmText="OK"
	showCancel={false}
	onConfirm={() => {
		modalOpen = false;
	}}
/>
<!-- end of markup -->
