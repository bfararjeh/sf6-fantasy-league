<script>
	import { untrack } from 'svelte';
	import { apiRequest } from '$lib/controllers/apiClient.js';
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { formatLeagueMsg, formatUtcTimestamp } from '$lib/utils/misc.js';

	/**
	 * @type {{
	 *   leagueId?: string | null,
	 *   leaguemates: import('$lib/types.js').LeagueMember[],
	 *   history: import('$lib/types.js').FeedEntry[],
	 *   chat: import('$lib/types.js').FeedEntry[],
	 *   onChatUpdate: (entries: import('$lib/types.js').FeedEntry[]) => void
	 * }}
	 */
	let { leagueId = null, leaguemates, history, chat, onChatUpdate } = $props();

	let chatInput = $state('');
	let sending = $state(false);

	/** @type {string | null | undefined} */
	let prevLeagueId = undefined;
	$effect(() => {
		const lid = leagueId;
		if (prevLeagueId !== undefined && prevLeagueId !== lid) {
			untrack(() => {
				chatInput = '';
				sending = false;
			});
		}
		prevLeagueId = lid;
	});

	let mergedFeed = $derived.by(() => {
		/** @type {({ kind: 'history', ts: string, ms: number, html: string } | { kind: 'chat', ts: string, ms: number, sender: string, message: string })[]} */
		const items = [];
		for (const entry of history) {
			const ts = entry.created_at || '';
			items.push({
				kind: 'history',
				ts,
				ms: Date.parse(ts) || 0,
				html: formatLeagueMsg(entry.message || '', leaguemates),
			});
		}
		for (const entry of chat) {
			const ts = entry.created_at || '';
			items.push({
				kind: 'chat',
				ts,
				ms: Date.parse(ts) || 0,
				sender: entry.sender || 'Unknown',
				message: entry.message || '',
			});
		}
		items.sort((a, b) => b.ms - a.ms);
		return items;
	});

	/** @param {SubmitEvent} [e] */
	async function sendChat(e) {
		e?.preventDefault();
		const message = chatInput.trim();
		if (!message || sending) return;
		const reqLid = leagueId;
		sending = true;
		chatInput = '';

		try {
			await apiRequest('/api/league/chat', {
				method: 'POST',
				body: { message },
			});
			if (leagueId !== reqLid) return;
			onChatUpdate([
				{
					created_at: new Date().toISOString(),
					sender: sessionStore.user || 'Unknown',
					message,
				},
				...chat,
			]);
		} catch (err) {
			if (leagueId !== reqLid) return;
			chatInput = message;
			const msg = err instanceof Error ? err.message : String(err);
			sessionStore.setStatus(`Failed to send message: ${msg}`, 2);
		} finally {
			if (leagueId === reqLid) {
				sending = false;
			}
		}
	}
</script>

<!-- markup -->
<section class="flex flex-col gap-3">
	<h2 class="text-xl font-bold lg:text-2xl">League Feed</h2>

	<div class="flex flex-col rounded-lg bg-tile-bg p-3 lg:p-4">
		<div
			class="flex h-64 flex-col gap-1 overflow-y-auto border-b border-white/10 pr-2 pb-3 lg:h-80 2xl:h-96"
		>
			{#if mergedFeed.length === 0}
				<p class="my-auto text-center text-sm text-white/50">No activity or messages yet.</p>
			{:else}
				{#each mergedFeed as row, i (`${row.kind}-${row.ts}-${i}`)}
					<div
						class="flex flex-col gap-0.5 py-1.5 text-xs sm:flex-row sm:items-baseline sm:justify-between sm:gap-4 lg:text-sm"
					>
						<div class="min-w-0 wrap-break-word">
							{#if row.kind === 'chat'}
								<span class="font-bold text-white">{row.sender}:</span>
								<span class="text-white/80">{row.message}</span>
							{:else}
								<!-- eslint-disable-next-line svelte/no-at-html-tags -->
								<span>{@html row.html}</span>
							{/if}
						</div>
						<span class="shrink-0 text-2xs text-white/40 tabular-nums lg:text-xs">
							{formatUtcTimestamp(row.ts, 'feed')}
						</span>
					</div>
				{/each}
			{/if}
		</div>

		<form onsubmit={sendChat} class="flex gap-2 pt-3 lg:gap-3 lg:pt-4">
			<input
				type="text"
				placeholder="Send a message..."
				maxlength={128}
				disabled={sending}
				bind:value={chatInput}
				class="min-w-0 flex-1 rounded-md border border-white/15 bg-card-bg px-3 py-2 text-sm text-white placeholder:text-white/40 focus:border-white/50 focus:outline-none disabled:opacity-50"
			/>
			<button
				type="submit"
				disabled={sending || !chatInput.trim()}
				class="btn-a shrink-0 px-4 lg:px-5"
			>
				{sending ? 'Sending...' : 'Send'}
			</button>
		</form>
	</div>
</section>
<!-- end of markup -->
