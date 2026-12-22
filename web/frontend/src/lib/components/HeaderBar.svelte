<script>
// @ts-nocheck
	import { goto } from "$app/navigation";
	import { BANNER_FLAVOUR } from "$lib/data/texts.js";
	import { apiRequest } from "$lib/controllers/apiClient.js";
	import { sessionStore } from "$lib/controllers/session.svelte.js";
	import { SoundManager } from "$lib/controllers/soundManager.js";

	let refreshCooldown = $state(false);
	let flavour = $state(BANNER_FLAVOUR[Math.floor(Math.random() * BANNER_FLAVOUR.length)]);

	let bannerConfig = $derived.by(() => {
		const msg = sessionStore.systemState?.banner_message;
		const updatedAt = sessionStore.systemState?.updated_at;
		const isFresh =
			msg &&
			updatedAt &&
			Date.now() - new Date(updatedAt).getTime() < 3 * 24 * 60 * 60 * 1000;

		if (isFresh) {
			if (msg.slice(0, 6) === "Scores") {
				return {
					text: msg,
					bg: "#ffc933",
					color: "#C55900",
				};
			}
			return {
				text: msg,
				bg: "#551aff",
				color: "#FFFFFF",
			};
		}

		return {
			text: flavour,
			bg: "#141f60",
			color: "#888888",
		};
	});

	async function onRefresh() {
		if (refreshCooldown || !sessionStore.refreshHandler) return;
		refreshCooldown = true;
		SoundManager.play("button");
		sessionStore.refreshPending = true;
		sessionStore.setStatus("Refreshing...", 0);

		try {
			await sessionStore.refreshHandler();
			sessionStore.setStatus("Refreshed!", 1);
		} catch (e) {
			sessionStore.setStatus(`Refresh failed: ${e.message}`, 2);
		} finally {
			sessionStore.refreshPending = false;
			setTimeout(() => {
				refreshCooldown = false;
			}, 5000);
		}
	}

	async function onLogout() {
		SoundManager.play("logout");
		try {
			await apiRequest("/api/auth/logout", { method: "POST" });
		} catch {
			// ignore logout request errors
		}
		sessionStore.clear();
		await goto("/login");
	}
</script>

<!-- markup -->
<header class="w-full min-h-[52px] sm:min-h-[60px] p-2 sm:p-[10px] flex items-center gap-1.5 sm:gap-[10px] shrink-0">
	<div
		class="flex-1 min-w-0 rounded-[6px] px-2.5 py-1.5 sm:px-[12px] sm:py-[8px] text-[11px] sm:text-[13px] font-medium leading-snug line-clamp-2 sm:line-clamp-none"
		style="background-color: {bannerConfig.bg}; color: {bannerConfig.color};"
	>
		{bannerConfig.text}
	</div>

	{#if sessionStore.showRefreshButton}
		<button
			type="button"
			title="Refresh"
			disabled={refreshCooldown}
			onclick={onRefresh}
			class="btn-b w-[34px] h-[34px] sm:w-[40px] sm:h-[40px] flex items-center justify-center shrink-0"
		>
			<img src="/icons/refresh.svg" alt="Refresh" class="w-6 h-6 sm:w-8 sm:h-8" />
		</button>
	{/if}

	<button
		type="button"
		title="Help"
		onclick={() => {
			SoundManager.play("button");
			sessionStore.helpOpen = true;
		}}
		class="btn-b w-[34px] h-[34px] sm:w-[40px] sm:h-[40px] flex items-center justify-center shrink-0"
	>
		<img src="/icons/help.svg" alt="Help" class="w-6 h-6 sm:w-8 sm:h-8" />
	</button>

	<button
		type="button"
		title="Settings"
		onclick={() => {
			SoundManager.play("button");
			sessionStore.settingsOpen = true;
		}}
		class="btn-b w-[34px] h-[34px] sm:w-[40px] sm:h-[40px] flex items-center justify-center shrink-0"
	>
		<img src="/icons/settings.svg" alt="Settings" class="w-6 h-6 sm:w-8 sm:h-8" />
	</button>

	<button
		type="button"
		title="Logout"
		onclick={onLogout}
		class="btn-c w-[34px] h-[34px] sm:w-[40px] sm:h-[40px] flex items-center justify-center shrink-0"
	>
		<img src="/icons/logout.svg" alt="Logout" class="w-6 h-6 sm:w-8 sm:h-8" />
	</button>
</header>
<!-- end of markup -->
