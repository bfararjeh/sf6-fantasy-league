<script>
// @ts-nocheck
	import ConfirmModal from "$lib/components/ConfirmModal.svelte";
	import EmptyLogo from "$lib/components/EmptyLogo.svelte";
	import { HOME_YAP } from "$lib/data/texts.js";
	import { apiRequest } from "$lib/controllers/apiClient.js";
	import { sessionStore } from "$lib/controllers/session.svelte.js";
	import { SoundManager } from "$lib/controllers/soundManager.js";
	import { getAvatarUrl } from "$lib/utils/misc.js";

	let fileInput = $state(null);
	let uploading = $state(false);
	let modalOpen = $state(false);
	let modalMessage = $state("");

	$effect(() => {
		sessionStore.activeHelpKey = "home";
		sessionStore.showRefreshButton = false;
		sessionStore.refreshHandler = null;
	});

	let welcomeFontSize = $derived.by(() => {
		const text = `Welcome back, ${sessionStore.user || ""}.`;
		const maxW = 850;
		const est = Math.floor((maxW / Math.max(text.length, 1)) * 1.65);
		return Math.max(24, Math.min(60, est));
	});

	async function onFileSelected(e) {
		const file = e.target.files?.[0];
		e.target.value = "";
		if (!file || sessionStore.systemState?.blocking) return;

		uploading = true;
		const formData = new FormData();
		formData.append("avatar", file);

		try {
			await apiRequest("/api/auth/avatar", {
				method: "POST",
				body: formData,
				isFormData: true,
			});
			sessionStore.bumpAvatarVersion();
			modalMessage = "Avatar updated successfuly!";
			modalOpen = true;
			SoundManager.play("success");
		} catch (err) {
			modalMessage = `Avatar updated failed: ${err.message}`;
			modalOpen = true;
			SoundManager.play("error");
		} finally {
			uploading = false;
		}
	}
</script>

<!-- markup -->
{#if sessionStore.systemState?.blocking}
	<div class="flex-1 flex items-center justify-center px-[25px]">
		<EmptyLogo />
	</div>
{:else}
	<div class="flex-1 flex flex-col justify-between overflow-y-auto px-4 sm:px-[25px] py-4 sm:py-[25px]">
		<!-- top row -->
		<div class="flex flex-col md:flex-row items-center gap-6 md:gap-8">
			<div class="flex flex-col items-center gap-3 shrink-0">
				<img
					src={getAvatarUrl(sessionStore.userId, sessionStore.avatarVersion)}
					alt={sessionStore.user}
					onerror={(e) => {
						e.currentTarget.src = "/images/uni_placeholder.png";
					}}
					class="w-[170px] h-[170px] sm:w-[250px] sm:h-[250px] object-cover border-[5px] border-white rounded-[5px]"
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
						SoundManager.play("prompt");
						fileInput?.click();
					}}
				>
					{uploading ? "Uploading..." : "Change Avatar"}
				</button>
			</div>

			<div class="flex-1 flex flex-col items-center justify-center gap-4 sm:gap-5 min-w-0 w-full">
				<h1
					class="font-bold text-center leading-tight break-words max-w-full text-[28px] sm:text-[44px] md:text-[56px]"
					style="font-size: clamp(26px, 5vw, {welcomeFontSize}px);"
				>
					Welcome back, {sessionStore.user || ""}.
				</h1>
				<p class="text-[12px] sm:text-[14px] text-center select-text text-white/90 break-all">
					User ID: {sessionStore.userId}
				</p>
			</div>
		</div>

		<!-- home yap -->
		<div class="flex-1 flex flex-col items-center justify-center px-2 sm:px-[50px] py-6 gap-4 max-w-[1050px] mx-auto">
			{#each HOME_YAP as paragraph}
				<p class="text-[14px] sm:text-[16px] text-center leading-relaxed select-text">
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
	onConfirm={() => (modalOpen = false)}
/>
<!-- end of markup -->
