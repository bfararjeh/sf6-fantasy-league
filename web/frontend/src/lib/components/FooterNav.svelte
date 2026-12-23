<script>
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';

	const BUTTONS = [
		{ label: 'League', href: '/league' },
		{ label: 'Leaderboards', href: '/leaderboards' },
		{ label: 'Home', href: '/home' },
		{ label: 'Events', href: '/events' },
		{ label: 'Trades', href: '/trades' },
	];
</script>

<!-- markup -->
<footer class="flex w-full shrink-0 flex-col">
	{#if sessionStore.systemState?.blocking}
		<div
			class="flex min-h-[72px] w-full items-center justify-center bg-btn-logout px-[10px] py-2 text-center text-[13px] font-bold text-white select-text sm:h-[100px] sm:text-[16px]"
		>
			{sessionStore.systemState.warning_message ||
				'Server connection has been lost. Please reload the app.'}
		</div>
	{:else}
		{#if sessionStore.systemState?.prompt_message}
			<div
				class="flex min-h-[24px] w-full items-center justify-center bg-[#2E7D32] px-[8px] py-1 text-center text-[11px] font-bold text-white select-text sm:text-[12px]"
			>
				{sessionStore.systemState.prompt_message}
			</div>
		{/if}
		<!--
			Using real <a href> links instead of <button onclick={goto}> enables SvelteKit's
			built-in `data-sveltekit-preload-data="hover"` (set in app.html) so pages start loading
			as soon as your cursor hovers over a tab.
		-->
		<nav class="flex w-full">
			{#each BUTTONS as btn (btn.href)}
				<a
					href={btn.href}
					class="footer-btn flex min-w-0 flex-1 items-center justify-center truncate border-0 px-1 text-[11px]! no-underline sm:text-[14px]!"
					onclick={() => {
						SoundManager.play('loaded');
					}}
				>
					{btn.label}
				</a>
			{/each}
		</nav>
	{/if}
</footer>
<!-- end of markup -->
