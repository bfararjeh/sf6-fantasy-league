<script>
// @ts-nocheck
	import { sessionStore } from "$lib/controllers/session.svelte.js";
	import { SoundManager } from "$lib/controllers/soundManager.js";

	const BUTTONS = [
		{ label: "League", href: "/league" },
		{ label: "Leaderboards", href: "/leaderboards" },
		{ label: "Home", href: "/home" },
		{ label: "Events", href: "/events" },
		{ label: "Trades", href: "/trades" },
	];
</script>

<!-- markup -->
<footer class="w-full shrink-0 flex flex-col">
	{#if sessionStore.systemState?.blocking}
		<div class="w-full min-h-[72px] sm:h-[100px] py-2 bg-[#700000] text-white text-[13px] sm:text-[16px] font-bold px-[10px] flex items-center justify-center text-center select-text">
			{sessionStore.systemState.warning_message || "Server connection has been lost. Please reload the app."}
		</div>
	{:else}
		{#if sessionStore.systemState?.prompt_message}
			<div class="w-full min-h-[24px] py-1 bg-[#2E7D32] text-white text-[11px] sm:text-[12px] font-bold px-[8px] flex items-center justify-center text-center select-text">
				{sessionStore.systemState.prompt_message}
			</div>
		{/if}
		<!--
			Using real <a href> links instead of <button onclick={goto}> enables SvelteKit's
			built-in `data-sveltekit-preload-data="hover"` (set in app.html) so pages start loading
			as soon as your cursor hovers over a tab.
		-->
		<nav class="w-full flex">
			{#each BUTTONS as btn}
				<a
					href={btn.href}
					class="footer-btn flex-1 min-w-0 border-0 px-1 truncate !text-[11px] sm:!text-[14px] flex items-center justify-center no-underline"
					onclick={() => {
						SoundManager.play("loaded");
					}}
				>
					{btn.label}
				</a>
			{/each}
		</nav>
	{/if}
</footer>
<!-- end of markup -->
