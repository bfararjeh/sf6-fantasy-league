<script>
	import { sessionStore } from '$lib/controllers/session.svelte.js';
</script>

<!-- markup -->
{#if sessionStore.crashError}
	<div class="fixed inset-0 z-100 overflow-auto bg-[#150DF7] p-8 font-mono text-[16px] text-white">
		<div class="mb-4 flex flex-wrap gap-3">
			<button
				type="button"
				onclick={() => window.location.reload()}
				class="cursor-pointer rounded-sm bg-white px-3 py-1.5 font-sans text-[14px] font-bold text-[#150DF7]"
			>
				Reload Page
			</button>
			<button
				type="button"
				onclick={() => {
					sessionStore.crashError = null;
				}}
				class="cursor-pointer rounded-sm border border-white/60 bg-transparent px-3 py-1.5 font-sans text-[14px] font-bold text-white"
			>
				Dismiss
			</button>
		</div>
		<pre class="whitespace-pre-wrap select-text">Unfortunately, the application has crashed.

Below is the full stack trace, you can report this issue on https://github.com/bfararjeh/sf6-fantasy-league/issues

{sessionStore.crashError}</pre>
	</div>
{/if}
<!-- end of markup -->
