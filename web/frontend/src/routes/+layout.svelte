<script>
// @ts-nocheck
	import "../app.css";
	import { onMount } from "svelte";
	import { page } from "$app/state";
	import { goto } from "$app/navigation";
	import HeaderBar from "$lib/components/HeaderBar.svelte";
	import FooterNav from "$lib/components/FooterNav.svelte";
	import SettingsModal from "$lib/components/SettingsModal.svelte";
	import CreditsModal from "$lib/components/CreditsModal.svelte";
	import HelpModal from "$lib/components/HelpModal.svelte";
	import BlueScreen from "$lib/components/BlueScreen.svelte";
	import { sessionStore } from "$lib/controllers/session.svelte.js";
	import { SoundManager } from "$lib/controllers/soundManager.js";

	let { data, children } = $props();

	let isAuthPage = $derived(
		page.url.pathname === "/login" || page.url.pathname === "/signup"
	);

	$effect(() => {
		sessionStore.setSession(data.session, data.systemState);
	});

	$effect(() => {
		if (!isAuthPage && sessionStore.systemState?.blocking && page.url.pathname !== "/home") {
			goto("/home");
		}
	});

	onMount(() => {
		SoundManager.init();
		if (data.session) {
			SoundManager.play("boot");
		} else {
			SoundManager.play("loaded");
		}

		const onErr = (e) => {
			if (e?.error) sessionStore.showCrash(e.error);
		};
		const onRej = (e) => {
			if (e?.reason instanceof Error) sessionStore.showCrash(e.reason);
		};
		window.addEventListener("error", onErr);
		window.addEventListener("unhandledrejection", onRej);
		return () => {
			window.removeEventListener("error", onErr);
			window.removeEventListener("unhandledrejection", onRej);
		};
	});
</script>

<!-- markup -->
<div class="flex flex-col h-screen w-full overflow-hidden bg-primary-bg text-white">
	{#if !isAuthPage}
		<HeaderBar />
	{/if}

	<main class="flex-1 min-h-0 flex flex-col overflow-hidden">
		{@render children()}
	</main>

	{#if !isAuthPage}
		<FooterNav />
	{/if}
</div>

<SettingsModal />
<CreditsModal />
<HelpModal />
<BlueScreen />
<!-- end of markup -->
