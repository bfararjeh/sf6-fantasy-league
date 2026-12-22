<script>
// @ts-nocheck
	import { sessionStore } from "$lib/controllers/session.svelte.js";
</script>

<!-- markup -->
{#if sessionStore.crashError}
	<div class="fixed inset-0 z-[100] bg-[#150DF7] text-white p-8 overflow-auto font-mono text-[16px]">
		<pre class="whitespace-pre-wrap select-text">Unfortunately, the application has crashed.

Below is the full stack trace, you can report this issue on https://github.com/bfararjeh/sf6-fantasy-league/issues

{sessionStore.crashError}</pre>
	</div>
{/if}
<!-- end of markup -->
