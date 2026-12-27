<script>
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { fallbackImg, formatUtcTimestamp, getAvatarUrl, getPlayerUrl } from '$lib/utils/misc.js';

	/**
	 * @type {{
	 *   historyGroups?: { wid: string, header: string, rows: import('$lib/types.js').TradeRow[] }[],
	 *   standings?: import('$lib/types.js').StandingEntry[],
	 *   myUserId?: string | null,
	 * }}
	 */
	let { historyGroups = [], standings = [], myUserId = null } = $props();

	/**
	 * @param {string} userId
	 * @returns {string}
	 */
	function getUsername(userId) {
		return standings.find((s) => s.user_id === userId)?.user_name || 'Unknown';
	}
</script>

<!-- markup -->
{#if historyGroups.length === 0}
	<section class="rounded-lg bg-tile-bg px-6 py-14 text-center text-sm text-white/50">
		No trades completed yet.
	</section>
{:else}
	<div class="flex flex-col gap-6">
		{#each historyGroups as group (group.wid)}
			<section class="flex flex-col gap-3 rounded-lg bg-tile-bg p-4 lg:p-6">
				<h2 class="text-lg font-bold lg:text-xl">{group.header}</h2>

				<div class="flex flex-col gap-2">
					{#each group.rows as trade (trade.trade_id)}
						<div class="flex flex-col gap-3 rounded-md bg-card-bg p-3.5 lg:p-4">
							<div class="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:items-center lg:gap-4">
								<div class="flex min-w-0 flex-wrap items-center gap-2 text-sm lg:col-span-4">
									<div class="flex min-w-0 items-center gap-2">
										<img
											src={getAvatarUrl(
												trade.initiator_id,
												trade.initiator_id === myUserId ? sessionStore.avatarVersion : 0,
											)}
											alt={getUsername(trade.initiator_id)}
											onerror={fallbackImg('/images/uni_placeholder.png')}
											class="size-7 shrink-0 rounded object-cover"
										/>
										<span class="truncate font-bold">{getUsername(trade.initiator_id)}</span>
									</div>

									<span class="text-xs text-white/45">with</span>

									{#if trade.receiver_id}
										<div class="flex min-w-0 items-center gap-2">
											<img
												src={getAvatarUrl(
													trade.receiver_id,
													trade.receiver_id === myUserId ? sessionStore.avatarVersion : 0,
												)}
												alt={getUsername(trade.receiver_id)}
												onerror={fallbackImg('/images/uni_placeholder.png')}
												class="size-7 shrink-0 rounded object-cover"
											/>
											<span class="truncate font-bold">{getUsername(trade.receiver_id)}</span>
										</div>
									{:else}
										<span class="font-bold text-white/60">Free Agent Pool</span>
									{/if}
								</div>

								<div class="grid grid-cols-2 gap-3 lg:contents">
									<div class="flex min-w-0 items-center gap-2.5 lg:col-span-3">
										<img
											src={getPlayerUrl(trade.initiator_player)}
											alt={trade.initiator_player}
											onerror={fallbackImg('/images/uni_placeholder.png')}
											class="size-10 shrink-0 rounded object-cover"
										/>
										<div class="min-w-0 leading-tight">
											<p class="truncate text-sm font-bold" title={trade.initiator_player}>
												{trade.initiator_player}
											</p>
											<p class="text-2xs font-bold text-forfeit">Out</p>
										</div>
									</div>

									<div class="flex min-w-0 items-center gap-2.5 lg:col-span-3">
										<img
											src={getPlayerUrl(trade.receiver_player)}
											alt={trade.receiver_player}
											onerror={fallbackImg('/images/uni_placeholder.png')}
											class="size-10 shrink-0 rounded object-cover"
										/>
										<div class="min-w-0 leading-tight">
											<p class="truncate text-sm font-bold" title={trade.receiver_player}>
												{trade.receiver_player}
											</p>
											<p class="text-2xs font-bold text-gain">In</p>
										</div>
									</div>
								</div>

								<span class="text-xs text-white/45 tabular-nums lg:col-span-2 lg:text-right">
									{formatUtcTimestamp(trade.completed_at, 'trade')}
								</span>
							</div>

							{#if trade.note}
								<p class="rounded bg-tile-bg px-3 py-1.5 text-xs text-white/70">
									"{trade.note}"
								</p>
							{/if}
						</div>
					{/each}
				</div>
			</section>
		{/each}
	</div>
{/if}
<!-- end of markup -->
