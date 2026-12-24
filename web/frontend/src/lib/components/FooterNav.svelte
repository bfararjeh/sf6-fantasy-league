<script>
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
</footer>
<!-- end of markup -->
