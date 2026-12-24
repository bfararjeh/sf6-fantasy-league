<script>
	import { untrack } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import ConfirmModal from '$lib/components/ConfirmModal.svelte';
	import EmptyLogo from '$lib/components/EmptyLogo.svelte';
	import HoverImage from '$lib/components/HoverImage.svelte';
	import UtpCarousel from '$lib/components/UtpCarousel.svelte';
	import { apiRequest } from '$lib/controllers/apiClient.js';
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';
	import {
		formatCountdown,
		formatUtcTimestamp,
		getAvatarUrl,
		getPlayerUrl,
	} from '$lib/utils/misc.js';

	/** @type {{ data: import('./$types').PageData }} */
	let { data } = $props();

	let standings = $derived(data.standings || []);
	let inLeague = $derived(data.in_league ?? standings.length > 0);
	let draftComplete = $derived(Boolean(data.draft_complete));
	let windows = $derived(data.windows || []);
	let tradeHistory = $derived(data.history || []);
	let tradeRequests = $derived(data.requests || []);
	let poolPlayers = $derived(data.pool_players || []);
	let loadError = $derived(data.loadError || null);

	// sub-views: "main" | "utp" | "utu" | "utu_create" | "history"
	/** @type {'main' | 'utp' | 'utu' | 'utu_create' | 'history'} */
	let subView = $state('main');
	let nowMs = $state(Date.now());
	let busy = $state(false);

	// U2P state
	let utpSearch = $state('');
	/** @type {import('$lib/types.js').PlayerRow | null} */
	let utpHoveredPlayer = $state(null);
	/** @type {import('$lib/types.js').PlayerRow | null} */
	let utpSelectedPool = $state(null);
	/** @type {import('$lib/types.js').StandingPlayer | null} */
	let utpSelectedMy = $state(null);
	let activeUtpPool = $derived(
		/** @type {import('$lib/types.js').PlayerRow | null} */ (utpSelectedPool || utpHoveredPlayer),
	);

	// U2U create state
	/** @type {import('$lib/types.js').StandingEntry | null} */
	let utuSelectedMate = $state(null);
	/** @type {import('$lib/types.js').StandingPlayer | null} */
	let utuCreateMyPlayer = $state(null);
	/** @type {import('$lib/types.js').StandingPlayer | null} */
	let utuCreateTheirPlayer = $state(null);
	let utuNote = $state('');

	/** @type {string | null | undefined} */
	let prevLeagueId = undefined;
	$effect(() => {
		const lid = sessionStore.activeLeagueId;
		if (prevLeagueId !== undefined && prevLeagueId !== lid) {
			untrack(() => {
				subView = 'main';
				utuSelectedMate = null;
				utuCreateMyPlayer = null;
				utuCreateTheirPlayer = null;
				utuNote = '';
				utpSelectedPool = null;
				utpSelectedMy = null;
				utpHoveredPlayer = null;
				utpSearch = '';
				confirmModal.open = false;
			});
		}
		prevLeagueId = lid;
	});

	/**
	 * @type {{
	 *   open: boolean,
	 *   title: string,
	 *   message: string,
	 *   confirmText: string,
	 *   cancelText: string,
	 *   cancelMessage: string,
	 *   action: (() => Promise<void>) | null,
	 * }}
	 */
	let confirmModal = $state({
		open: false,
		title: '',
		message: '',
		confirmText: 'Confirm',
		cancelText: 'Cancel',
		cancelMessage: '',
		action: null,
	});

	let tradesRefreshSeq = 0;

	async function refreshTrades() {
		const seq = ++tradesRefreshSeq;
		const reqLid = sessionStore.activeLeagueId ?? null;
		/** @type {{ in_league?: boolean, draft_complete?: boolean, standings?: import('$lib/types.js').StandingEntry[], windows?: import('$lib/types.js').TradeWindow[], history?: import('$lib/types.js').TradeRow[], requests?: import('$lib/types.js').TradeRequest[], pool_players?: import('$lib/types.js').PlayerRow[] }} */
		const res = await apiRequest('/api/trades');
		if (seq !== tradesRefreshSeq || (reqLid && sessionStore.activeLeagueId !== reqLid)) return;
		loadError = null;
		standings = res.standings || [];
		windows = res.windows || [];
		tradeHistory = res.history || [];
		tradeRequests = res.requests || [];
		poolPlayers = res.pool_players || [];
		inLeague = res.in_league ?? standings.length > 0;
		draftComplete = Boolean(res.draft_complete);
	}

	$effect(() => {
		sessionStore.activeHelpKey = 'trades';
		sessionStore.showRefreshButton = true;
		sessionStore.refreshHandler = refreshTrades;
	});

	$effect(() => {
		const id = setInterval(() => {
			nowMs = Date.now();
		}, 500);
		return () => clearInterval(id);
	});

	let myUserId = $derived(sessionStore.userId);
	let myTeamPlayers = $derived(standings.find((t) => t.user_id === myUserId)?.players || []);

	let currentWindow = $derived(
		windows.find((w) => {
			const s = new Date(w.start_date).getTime();
			const e = new Date(w.end_date).getTime();
			return s <= nowMs && nowMs <= e;
		}) || null,
	);

	/** @type {number | null | undefined} */
	let lastActiveWindowId = undefined;

	$effect(() => {
		const activeId = currentWindow ? currentWindow.id : null;
		if (lastActiveWindowId === undefined) {
			lastActiveWindowId = activeId;
			return;
		}
		if (lastActiveWindowId !== activeId) {
			lastActiveWindowId = activeId;
			refreshTrades().catch(() => {});
		}
	});

	let nextWindow = $derived.by(() => {
		const sorted = [...windows].sort(
			(a, b) => new Date(a.start_date).getTime() - new Date(b.start_date).getTime(),
		);
		return sorted.find((w) => new Date(w.start_date).getTime() > nowMs) || null;
	});

	let tradesRemaining = $derived.by(() => {
		if (!currentWindow) return 0;
		const used = tradeHistory.filter(
			(d) =>
				(d.initiator_id === myUserId || d.receiver_id === myUserId) &&
				d.trade_window_id === currentWindow.id,
		).length;
		return Math.max(0, 2 - used);
	});

	let countdownText = $derived.by(() => {
		const target = currentWindow
			? new Date(currentWindow.end_date).getTime()
			: nextWindow
				? new Date(nextWindow.start_date).getTime()
				: null;
		if (!target) return '--d --h --m --s';
		return formatCountdown(Math.floor((target - nowMs) / 1000));
	});

	let windowEndText = $derived.by(() => {
		if (!currentWindow) return '';
		const total = Math.floor((new Date(currentWindow.end_date).getTime() - nowMs) / 1000);
		if (total <= 0) return 'Window closing...';
		return `Window closes in ${formatCountdown(total)}`;
	});

	let filteredPoolPlayers = $derived.by(() => {
		const q = utpSearch.trim().toLowerCase();
		if (!q) return poolPlayers;
		return poolPlayers.filter((p) => p.name.toLowerCase().includes(q));
	});

	let incomingRequests = $derived(tradeRequests.filter((r) => r.receiver_id === myUserId));
	let outgoingRequests = $derived(tradeRequests.filter((r) => r.initiator_id === myUserId));

	let historyGroups = $derived.by(() => {
		const winById = Object.fromEntries(windows.map((w) => [String(w.id), w]));
		/** @type {Record<string, import('$lib/types.js').TradeRow[]>} */
		const groups = {};
		for (const t of tradeHistory) {
			const wid = String(t.trade_window_id);
			if (!groups[wid]) groups[wid] = [];
			groups[wid].push(t);
		}
		return Object.keys(groups)
			.sort((a, b) => Number(b) - Number(a))
			.map((wid) => {
				const w = winById[wid];
				const header = w
					? `${formatUtcTimestamp(w.start_date, 'monthDay')} - ${formatUtcTimestamp(w.end_date, 'monthDayYear')}`
					: `Window ${wid}`;
				const rows = [...groups[wid]].sort(
					(a, b) => new Date(b.completed_at).getTime() - new Date(a.completed_at).getTime(),
				);
				return { wid, header, rows };
			});
	});

	/**
	 * @param {string} userId
	 * @returns {string}
	 */
	function getUsername(userId) {
		const found = standings.find((s) => s.user_id === userId);
		return found ? found.user_name : 'Unknown';
	}

	function goToUtp() {
		utpSearch = '';
		utpSelectedPool = null;
		utpSelectedMy = null;
		utpHoveredPlayer = poolPlayers[0] || null;
		subView = 'utp';
		SoundManager.play('loaded');
	}

	function goToUtu() {
		subView = 'utu';
		SoundManager.play('loaded');
	}

	function goToUtuCreate() {
		utuSelectedMate = null;
		utuCreateMyPlayer = null;
		utuCreateTheirPlayer = null;
		utuNote = '';
		subView = 'utu_create';
		SoundManager.play('loaded');
	}

	function confirmUtpTrade() {
		if (!utpSelectedPool || !utpSelectedMy) return;
		const poolName = utpSelectedPool.name;
		const myName = utpSelectedMy.player_name;

		SoundManager.play('prompt');
		confirmModal = {
			open: true,
			title: 'Confirm Trade',
			message: `Trade ${myName} to the pool in exchange for ${poolName}?`,
			confirmText: 'Confirm',
			cancelText: 'Cancel',
			cancelMessage: 'Trade cancelled.',
			action: async () => {
				busy = true;
				sessionStore.setStatus('Trading player...', 0);
				try {
					await apiRequest('/api/trades/pool', {
						method: 'POST',
						body: { give_player: myName, receive_player: poolName },
					});
					await refreshTrades();
					subView = 'main';
					sessionStore.setStatus('Player traded successfully!', 1);
				} catch (err) {
					const msg = err instanceof Error ? err.message : String(err);
					sessionStore.setStatus(`Failed to trade player: ${msg}`, 2);
				} finally {
					busy = false;
				}
			},
		};
	}

	/** @param {import('$lib/types.js').TradeRequest} r */
	function acceptRequest(r) {
		SoundManager.play('prompt');
		confirmModal = {
			open: true,
			title: 'Accept Trade',
			message: `Accept ${getUsername(r.initiator_id)}'s offer of ${r.initiator_player} for ${r.receiver_player}?`,
			confirmText: 'Accept',
			cancelText: 'Cancel',
			cancelMessage: 'Accept aborted.',
			action: async () => {
				busy = true;
				sessionStore.setStatus('Accepting trade...', 0);
				try {
					await apiRequest(`/api/trades/request/${r.request_id}/accept`, {
						method: 'POST',
					});
					await refreshTrades();
					subView = 'main';
					sessionStore.setStatus('Player traded successfully!', 1);
				} catch (err) {
					const msg = err instanceof Error ? err.message : String(err);
					sessionStore.setStatus(`Failed to accept trade: ${msg}`, 2);
				} finally {
					busy = false;
				}
			},
		};
	}

	/** @param {import('$lib/types.js').TradeRequest} r */
	function rejectRequest(r) {
		SoundManager.play('prompt');
		confirmModal = {
			open: true,
			title: 'Reject Trade',
			message: `Reject ${getUsername(r.initiator_id)}'s offer of ${r.initiator_player} for ${r.receiver_player}?`,
			confirmText: 'Reject',
			cancelText: 'Cancel',
			cancelMessage: 'Reject aborted.',
			action: async () => {
				busy = true;
				sessionStore.setStatus('Rejecting trade...', 0);
				try {
					await apiRequest(`/api/trades/request/${r.request_id}/reject`, {
						method: 'POST',
					});
					await refreshTrades();
					sessionStore.setStatus('Request rejected successfully. Low-ball?', 1);
				} catch (err) {
					const msg = err instanceof Error ? err.message : String(err);
					sessionStore.setStatus(`Failed to reject trade: ${msg}`, 2);
				} finally {
					busy = false;
				}
			},
		};
	}

	/** @param {import('$lib/types.js').TradeRequest} r */
	function cancelRequest(r) {
		SoundManager.play('prompt');
		confirmModal = {
			open: true,
			title: 'Cancel Request',
			message: `Cancel your request of ${r.receiver_player} for ${r.initiator_player}?`,
			confirmText: 'Cancel Request',
			cancelText: 'Back',
			cancelMessage: 'Cancel aborted.',
			action: async () => {
				busy = true;
				sessionStore.setStatus('Cancelling request...', 0);
				try {
					await apiRequest(`/api/trades/request/${r.request_id}`, {
						method: 'DELETE',
					});
					await refreshTrades();
					sessionStore.setStatus('Request cancelled successfully!', 1);
				} catch (err) {
					const msg = err instanceof Error ? err.message : String(err);
					sessionStore.setStatus(`Failed to cancel request: ${msg}`, 2);
				} finally {
					busy = false;
				}
			},
		};
	}

	function confirmCreateRequest() {
		if (!utuSelectedMate || !utuCreateMyPlayer || !utuCreateTheirPlayer) return;
		const myName = utuCreateMyPlayer.player_name;
		const theirName = utuCreateTheirPlayer.player_name;
		const mate = utuSelectedMate;

		SoundManager.play('prompt');
		confirmModal = {
			open: true,
			title: 'Confirm Request',
			message: `Send ${mate.user_name} a request: ${myName} for ${theirName}?`,
			confirmText: 'Confirm',
			cancelText: 'Cancel',
			cancelMessage: 'Request cancelled.',
			action: async () => {
				busy = true;
				sessionStore.setStatus('Sending request...', 0);
				try {
					await apiRequest('/api/trades/request', {
						method: 'POST',
						body: {
							receiver_id: mate.user_id,
							initiator_player: myName,
							receiver_player: theirName,
							note: utuNote.trim() || null,
						},
					});
					utuNote = '';
					await refreshTrades();
					subView = 'main';
					sessionStore.setStatus('Request sent successfully!', 1);
				} catch (err) {
					const msg = err instanceof Error ? err.message : String(err);
					sessionStore.setStatus(`Failed to send request: ${msg}`, 2);
				} finally {
					busy = false;
				}
			},
		};
	}
</script>

<!-- markup -->
<div class="flex min-h-0 flex-1 flex-col">
	<div
		class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pt-3.75 sm:gap-7.5 sm:px-12.5"
	>
		<!-- title row -->
		<div
			class="mx-auto flex w-full max-w-275 shrink-0 flex-col items-center gap-3 md:grid md:grid-cols-3 md:items-start md:gap-5"
		>
			<div class="hidden md:block"></div>
			<h1 class="text-center text-[36px] leading-none font-bold sm:text-[48px] md:text-[64px]">
				Trades
			</h1>
			<div class="flex justify-center md:justify-end md:pr-2.5">
				{#if !loadError && inLeague && draftComplete}
					<button
						type="button"
						class="btn-a"
						onclick={() => {
							SoundManager.play('button');
							subView = subView === 'history' ? 'main' : 'history';
						}}
					>
						{subView === 'history' ? 'Trade Page' : 'Trade History'}
					</button>
				{/if}
			</div>
		</div>

		<!-- main content stack -->
		<div class="mx-auto flex min-h-0 w-full max-w-275 flex-1 flex-col">
			{#if loadError}
				<div class="flex flex-1 flex-col items-center justify-center gap-4 pb-25 text-center">
					<p class="max-w-120 text-[16px] text-[#FFD700]">{loadError}</p>
					<button
						type="button"
						class="btn-a px-5"
						onclick={() => {
							SoundManager.play('button');
							invalidateAll();
						}}
					>
						Retry
					</button>
				</div>
			{:else if !inLeague}
				<div class="flex flex-1 items-center justify-center pb-25">
					<p class="text-center text-[16px] text-[#AAAAAA]">
						You can't trade if you're not in a league!
					</p>
				</div>
			{:else if !draftComplete}
				<div class="flex flex-1 items-center justify-center pb-25">
					<p class="text-center text-[16px] text-[#AAAAAA]">
						Complete your league's draft before trading!
					</p>
				</div>
			{:else if subView === 'history'}
				<!-- TRADE HISTORY -->
				<div class="flex flex-1 flex-col gap-7.5 overflow-y-auto px-0 pb-6 sm:px-5">
					{#if tradeHistory.length === 0}
						<div class="flex flex-1 items-center justify-center pb-25">
							<EmptyLogo />
						</div>
					{:else}
						{#each historyGroups as group (group.wid)}
							<div class="flex flex-col gap-3">
								<h2
									class="border-b border-[#333333] pb-1 text-[18px] font-bold text-white sm:text-[20px]"
								>
									{group.header}
								</h2>
								<div class="overflow-x-auto rounded-sm border-2 border-[#444444]">
									<table class="w-full min-w-135 border-collapse text-center">
										<thead class="border-b-2 border-[#444444] bg-card-bg">
											<tr class="text-[14px] font-bold text-white sm:text-[16px]">
												<th class="px-3 py-2">Initiator</th>
												<th class="px-3 py-2">Out</th>
												<th class="px-3 py-2">In</th>
												<th class="px-3 py-2">Trade Partner</th>
												<th class="px-3 py-2">Date</th>
											</tr>
										</thead>
										<tbody>
											{#each group.rows as trade (trade.trade_id)}
												<tr class="h-23.75 border-b border-[#222222]">
													<td class="px-3 py-2">
														<div class="flex flex-col items-center gap-1">
															<HoverImage
																src={getAvatarUrl(trade.initiator_id, sessionStore.avatarVersion)}
																alt={getUsername(trade.initiator_id)}
																size={75}
																hoverScale={1.0}
																tooltip={getUsername(trade.initiator_id)}
															/>
															<span class="text-[12px] text-[#CCCCCC]">
																{getUsername(trade.initiator_id)}
															</span>
														</div>
													</td>
													<td class="px-3 py-2">
														<div class="flex flex-col items-center gap-1">
															<HoverImage
																src={getPlayerUrl(trade.initiator_player)}
																alt={trade.initiator_player}
																size={75}
																hoverScale={1.0}
																tooltip={trade.initiator_player}
															/>
															<span class="text-[12px] text-[#CCCCCC]">
																{trade.initiator_player}
															</span>
														</div>
													</td>
													<td class="px-3 py-2">
														<div class="flex flex-col items-center gap-1">
															<HoverImage
																src={getPlayerUrl(trade.receiver_player)}
																alt={trade.receiver_player}
																size={75}
																hoverScale={1.0}
																tooltip={trade.receiver_player}
															/>
															<span class="text-[12px] text-[#CCCCCC]">
																{trade.receiver_player}
															</span>
														</div>
													</td>
													<td class="px-3 py-2">
														{#if trade.receiver_id}
															<div class="flex flex-col items-center gap-1">
																<HoverImage
																	src={getAvatarUrl(trade.receiver_id, sessionStore.avatarVersion)}
																	alt={getUsername(trade.receiver_id)}
																	size={75}
																	hoverScale={1.0}
																	tooltip={getUsername(trade.receiver_id)}
																/>
																<span class="text-[12px] text-[#CCCCCC]">
																	{getUsername(trade.receiver_id)}
																</span>
															</div>
														{:else}
															<span class="text-[#666666]">Pool</span>
														{/if}
													</td>
													<td class="px-3 py-2 text-[#666666]">
														<div>{formatUtcTimestamp(trade.completed_at, 'trade')}</div>
														{#if trade.note}
															<div class="mt-1 max-w-45 text-[11px] text-[#AAAAAA] italic">
																"{trade.note}"
															</div>
														{/if}
													</td>
												</tr>
											{/each}
										</tbody>
									</table>
								</div>
							</div>
						{/each}
					{/if}
				</div>
			{:else if !currentWindow || (tradesRemaining === 0 && subView !== 'utu')}
				<!-- COUNTDOWN PAGE -->
				<div class="flex flex-1 flex-col items-center justify-between gap-8 py-4">
					<div class="flex flex-col items-center gap-2">
						<div
							class="rounded-lg bg-badge-red px-5 py-2.5 text-center text-[22px] font-bold text-white sm:text-[32px]"
						>
							{countdownText}
						</div>
						<p class="text-center text-[12px] text-[#AAAAAA]">
							{#if currentWindow}
								You've used all your trades. Window closes {formatUtcTimestamp(
									currentWindow.end_date,
									'longMonthDayTime',
								)}.
							{:else if nextWindow}
								Trade window opens at {formatUtcTimestamp(
									nextWindow.start_date,
									'longMonthDayTime',
								)}.
							{:else}
								No upcoming trade windows.
							{/if}
						</p>
						{#if currentWindow && tradesRemaining === 0 && tradeRequests.length > 0}
							<button type="button" class="btn-a px-4" onclick={goToUtu}>
								Manage Pending Requests ({tradeRequests.length})
							</button>
						{/if}
					</div>

					<div class="flex w-full max-w-125 flex-col gap-2 pb-4">
						{#each windows as w (w.id)}
							{const endMs = $derived(new Date(w.end_date).getTime())}
							{const isActive = $derived(currentWindow && w.id === currentWindow.id)}
							{const isNext = $derived(nextWindow && w.id === nextWindow.id)}
							{const isPast = $derived(endMs < nowMs)}
							{const bg = $derived(isActive ? '#2a1f0f' : isNext ? '#1f301f' : '#0d0d1a')}
							{const border = $derived(
								isActive ? '#E87700' : isNext ? '#3EA702' : isPast ? '#555555' : '#1F4768',
							)}
							{const tagText = $derived(
								isActive ? 'Active' : isNext ? 'Next' : isPast ? 'Past' : 'Upcoming',
							)}
							{const tagColor = $derived(
								isActive ? '#E87700' : isNext ? '#3EA702' : isPast ? '#555555' : '#339FF8',
							)}

							<div
								class="flex items-center justify-between rounded-md border px-3.75 py-2.5"
								style="background-color: {bg}; border-color: {border};"
							>
								<span class="text-[14px]" style="color: {isPast ? '#686868' : '#FFFFFF'};">
									{formatUtcTimestamp(w.start_date, 'monthDay')} to {formatUtcTimestamp(
										w.end_date,
										'monthDayYear',
									)}
								</span>
								<span class="text-[12px] font-bold" style="color: {tagColor};">
									{tagText}
								</span>
							</div>
						{/each}
					</div>
				</div>
			{:else if subView === 'main'}
				<!-- TRADE SELECTION PAGE -->
				<div class="flex flex-1 flex-col justify-between pb-4">
					<div class="grid grid-cols-1 items-center gap-6 py-4 md:grid-cols-[1fr_1px_1fr]">
						<div class="flex flex-col items-center gap-4 p-2 text-center">
							<h2 class="text-[30px] leading-none font-bold text-white sm:text-[48px]">
								Market Trade
							</h2>
							<div class="flex w-45 justify-center sm:w-62.5">
								<HoverImage
									src="/images/u2p.png"
									alt="Market Trade"
									size={250}
									hoverScale={1.08}
									onclick={goToUtp}
								/>
							</div>
							<p class="max-w-85 text-[14px] text-[#AAAAAA] sm:text-[16px]">
								Trade with any free player in the open player pool.
							</p>
							<div class="hidden h-5.5 md:block"></div>
						</div>

						<div class="hidden h-85 w-px bg-[#444444] md:block"></div>

						<div class="flex flex-col items-center gap-4 p-2 text-center">
							<h2 class="text-[30px] leading-none font-bold text-white sm:text-[48px]">
								Manager Trade
							</h2>
							<div class="flex w-45 justify-center sm:w-62.5">
								<HoverImage
									src="/images/u2u.png"
									alt="Manager Trade"
									size={250}
									hoverScale={1.08}
									onclick={goToUtu}
								/>
							</div>
							<p class="max-w-85 text-[14px] text-[#AAAAAA] sm:text-[16px]">
								Accept, reject, and create trades for owned players.
							</p>
							<div
								class="flex h-5.5 items-center justify-center rounded-sm border px-2.5 py-0.5 text-[11px] font-bold"
								style={tradeRequests.length > 0
									? 'color:#C6DFC3; background-color:#02830D; border-color:#16C506;'
									: 'color:#C6DFC3; background-color:#86551C; border-color:#F79400;'}
							>
								{tradeRequests.length > 0
									? `${tradeRequests.length} pending requests.`
									: 'No pending requests.'}
							</div>
						</div>
					</div>

					<div class="flex flex-col items-center gap-2.5">
						<div class="rounded-lg bg-badge-red px-2.5 py-1.25 text-[16px] font-bold text-white">
							{tradesRemaining} trades remaining!
						</div>
						<div class="text-[12px] text-[#AAAAAA]">{windowEndText}</div>
					</div>
				</div>
			{:else if subView === 'utp'}
				<!-- U2P MARKET TRADE -->
				<div class="flex flex-1 flex-col justify-between gap-5 pb-4">
					<div class="flex flex-col items-center gap-2.5">
						<input
							type="text"
							placeholder="Search players..."
							bind:value={utpSearch}
							readonly={utpSelectedPool !== null}
							class="sf-input h-7.5 w-62.5"
						/>

						<div class="text-center text-[20px] font-bold text-white">
							{activeUtpPool ? activeUtpPool.name : 'Select a player'}
						</div>
						{#if activeUtpPool}
							<div class="text-center text-[13px] text-[#BBBBBB]">
								{activeUtpPool.region} • {activeUtpPool.cum_points ?? 0} pts
							</div>
						{/if}

						<UtpCarousel
							players={filteredPoolPlayers}
							selected={utpSelectedPool}
							onHover={(p) => {
								if (!utpSelectedPool) utpHoveredPlayer = p;
							}}
							onSelect={(p) => {
								if (utpSelectedPool && utpSelectedPool.name === p.name) {
									utpSelectedPool = null;
									utpSearch = '';
								} else {
									utpSelectedPool = p;
								}
							}}
						/>
					</div>

					<div class="flex flex-wrap items-center justify-center gap-5">
						{#each myTeamPlayers as player (player.player_name)}
							{const selected = $derived(utpSelectedMy?.player_name === player.player_name)}
							<button
								type="button"
								onclick={() => {
									utpSelectedMy = selected ? null : player;
								}}
								class="flex cursor-pointer flex-col items-center gap-1.25 border-0 bg-transparent p-0 transition-opacity"
								style="opacity: {selected || utpSelectedMy === null ? 1 : 0.35};"
							>
								<HoverImage
									src={getPlayerUrl(player.player_name)}
									alt={player.player_name}
									size={130}
								/>
								<span class="text-[16px] font-bold text-white">{player.player_name}</span>
								<span class="text-[12px] font-bold text-gain">{player.points ?? 0} pts</span>
								<span class="text-[12px] text-[#BBBBBB]">
									{formatUtcTimestamp(player.joined_at, 'date')}
								</span>
							</button>
						{/each}
					</div>

					<div class="flex items-center justify-center gap-5">
						<button
							type="button"
							class="btn-f w-25"
							disabled={busy || !utpSelectedPool || !utpSelectedMy}
							onclick={confirmUtpTrade}
						>
							Confirm
						</button>
						<button
							type="button"
							class="btn-e w-25"
							onclick={() => {
								subView = 'main';
								SoundManager.play('button');
							}}
						>
							Back
						</button>
					</div>
				</div>
			{:else if subView === 'utu'}
				<!-- U2U MANAGER TRADE -->
				<div class="flex min-h-0 flex-1 flex-col gap-5 pb-4">
					<div class="grid min-h-0 flex-1 grid-cols-1 gap-5 md:grid-cols-[1fr_1px_1fr]">
						<!-- Incoming -->
						<div class="flex min-h-0 flex-col gap-2.5">
							<h2 class="text-center text-[24px] font-bold">Incoming Requests</h2>
							<div class="flex flex-1 flex-col gap-2.5 overflow-y-auto p-3.75">
								{#if incomingRequests.length === 0}
									<div class="flex flex-1 items-center justify-center">
										<EmptyLogo />
									</div>
								{:else}
									{#each incomingRequests as r (r.request_id)}
										<div
											class="flex flex-col gap-2 rounded-lg border border-[#333333] bg-card-dark p-2.5 sm:p-2.5"
										>
											<div class="flex items-center justify-around gap-2 sm:gap-2.5">
												<div class="flex w-27.5 flex-col items-center gap-1 sm:w-35">
													<HoverImage
														src={getPlayerUrl(r.initiator_player)}
														alt={r.initiator_player}
														size={140}
													/>
													<div
														class="text-center text-sm/tight font-bold text-[#36D136] sm:text-[16px]"
													>
														You Get<br />{r.initiator_player}
													</div>
												</div>
												<div class="flex w-27.5 flex-col items-center gap-1 sm:w-35">
													<HoverImage
														src={getPlayerUrl(r.receiver_player)}
														alt={r.receiver_player}
														size={140}
													/>
													<div
														class="text-center text-sm/tight font-bold text-[#FF4545] sm:text-[16px]"
													>
														You Give<br />{r.receiver_player}
													</div>
												</div>
											</div>

											<div class="flex items-center justify-center gap-6.25 pt-1">
												<div class="flex flex-col items-center gap-1.25">
													<span class="text-[16px] font-bold">
														From: {getUsername(r.initiator_id)}
													</span>
													<HoverImage
														src={getAvatarUrl(r.initiator_id, sessionStore.avatarVersion)}
														alt={getUsername(r.initiator_id)}
														size={75}
													/>
													<span class="text-[13px] text-[#888888]">
														{formatUtcTimestamp(r.created_at, 'trade')}
													</span>
												</div>
												<div class="flex flex-col gap-2.5">
													<button
														type="button"
														disabled={busy || tradesRemaining === 0}
														class="btn-f flex size-8.75 items-center justify-center p-0"
														onclick={() => acceptRequest(r)}
													>
														O
													</button>
													<button
														type="button"
														disabled={busy}
														class="btn-e flex size-8.75 items-center justify-center p-0"
														onclick={() => rejectRequest(r)}
													>
														X
													</button>
												</div>
											</div>
											{#if r.note}
												<p
													class="rounded-sm border border-[#2a2f5a] bg-[#0d122d] px-2.5 py-1.5 text-center text-[12px] text-[#CCCCCC] italic"
												>
													"{r.note}"
												</p>
											{/if}
										</div>
									{/each}
								{/if}
							</div>
						</div>

						<div class="hidden bg-[#444444] md:block"></div>

						<!-- Outgoing -->
						<div class="flex min-h-0 flex-col gap-2.5">
							<h2 class="text-center text-[24px] font-bold">Outgoing Requests</h2>
							<div class="flex flex-1 flex-col gap-2.5 overflow-y-auto p-3.75">
								{#if outgoingRequests.length === 0}
									<div class="flex flex-1 items-center justify-center">
										<EmptyLogo />
									</div>
								{:else}
									{#each outgoingRequests as r (r.request_id)}
										<div
											class="flex flex-col gap-2 rounded-lg border border-[#333333] bg-card-dark p-2.5 sm:p-2.5"
										>
											<div class="flex items-center justify-around gap-2 sm:gap-2.5">
												<div class="flex w-27.5 flex-col items-center gap-1 sm:w-35">
													<HoverImage
														src={getPlayerUrl(r.initiator_player)}
														alt={r.initiator_player}
														size={140}
													/>
													<div
														class="text-center text-sm/tight font-bold text-[#FF4545] sm:text-[16px]"
													>
														You Give<br />{r.initiator_player}
													</div>
												</div>
												<div class="flex w-27.5 flex-col items-center gap-1 sm:w-35">
													<HoverImage
														src={getPlayerUrl(r.receiver_player)}
														alt={r.receiver_player}
														size={140}
													/>
													<div
														class="text-center text-sm/tight font-bold text-[#36D136] sm:text-[16px]"
													>
														You Get<br />{r.receiver_player}
													</div>
												</div>
											</div>

											<div class="flex items-center justify-center gap-6.25 pt-1">
												<div class="flex flex-col items-center gap-1.25">
													<span class="text-[16px] font-bold">
														To: {getUsername(r.receiver_id)}
													</span>
													<HoverImage
														src={getAvatarUrl(r.receiver_id, sessionStore.avatarVersion)}
														alt={getUsername(r.receiver_id)}
														size={75}
													/>
													<span class="text-[13px] text-[#888888]">
														{formatUtcTimestamp(r.created_at, 'trade')}
													</span>
												</div>
												<button
													type="button"
													disabled={busy}
													class="btn-e flex size-8.75 items-center justify-center p-0"
													onclick={() => cancelRequest(r)}
												>
													X
												</button>
											</div>
											{#if r.note}
												<p
													class="rounded-sm border border-[#2a2f5a] bg-[#0d122d] px-2.5 py-1.5 text-center text-[12px] text-[#CCCCCC] italic"
												>
													"{r.note}"
												</p>
											{/if}
										</div>
									{/each}
								{/if}
							</div>
						</div>
					</div>

					<div class="flex shrink-0 items-center justify-center gap-5">
						<button
							type="button"
							disabled={busy || tradesRemaining === 0}
							class="btn-f w-25"
							onclick={goToUtuCreate}
						>
							Request
						</button>
						<button
							type="button"
							class="btn-e w-25"
							onclick={() => {
								subView = 'main';
								SoundManager.play('error');
							}}
						>
							Back
						</button>
					</div>
				</div>
			{:else if subView === 'utu_create'}
				<!-- U2U CREATE REQUEST -->
				<div class="flex flex-1 flex-col justify-between gap-5 pb-4">
					{#if !utuSelectedMate}
						<div class="flex flex-1 flex-col items-center justify-center gap-7.5">
							<h2 class="text-[24px] font-bold text-white">Select a trade partner</h2>
							<div class="flex flex-wrap items-center justify-center gap-10">
								{#each standings.filter((m) => m.user_id !== myUserId) as mate (mate.user_id)}
									<button
										type="button"
										onclick={() => {
											utuSelectedMate = mate;
											utuCreateMyPlayer = null;
											utuCreateTheirPlayer = null;
											utuNote = '';
											SoundManager.play('button');
										}}
										class="flex cursor-pointer flex-col items-center gap-2.5 border-0 bg-transparent p-0 text-white"
									>
										<HoverImage
											src={getAvatarUrl(mate.user_id, sessionStore.avatarVersion)}
											alt={mate.user_name}
											size={150}
											hoverScale={1.08}
										/>
										<span class="text-[16px] font-bold">{mate.user_name}</span>
									</button>
								{/each}
							</div>
						</div>
					{:else}
						<div class="flex flex-1 flex-col items-center justify-center gap-5">
							<div class="flex flex-col items-center gap-2.5">
								<h3 class="text-[18px] font-bold">{utuSelectedMate.user_name}'s Team</h3>
								<div class="flex flex-wrap items-center justify-center gap-10">
									{#each utuSelectedMate.players || [] as player (player.player_name)}
										{const sel = $derived(utuCreateTheirPlayer?.player_name === player.player_name)}
										<button
											type="button"
											onclick={() => {
												utuCreateTheirPlayer = sel ? null : player;
											}}
											class="flex cursor-pointer flex-col items-center gap-1.25 border-0 bg-transparent p-0 transition-opacity"
											style="opacity: {sel || utuCreateTheirPlayer === null ? 1 : 0.35};"
										>
											<HoverImage
												src={getPlayerUrl(player.player_name)}
												alt={player.player_name}
												size={100}
											/>
											<span class="text-[14px] font-bold text-white">{player.player_name}</span>
											<span class="text-[12px] font-bold text-gain">{player.points ?? 0} pts</span>
										</button>
									{/each}
								</div>
							</div>

							<div class="mt-4 flex flex-col items-center gap-2.5">
								<h3 class="text-[18px] font-bold">Your Team</h3>
								<div class="flex flex-wrap items-center justify-center gap-10">
									{#each myTeamPlayers as player (player.player_name)}
										{const sel = $derived(utuCreateMyPlayer?.player_name === player.player_name)}
										<button
											type="button"
											onclick={() => {
												utuCreateMyPlayer = sel ? null : player;
											}}
											class="flex cursor-pointer flex-col items-center gap-1.25 border-0 bg-transparent p-0 transition-opacity"
											style="opacity: {sel || utuCreateMyPlayer === null ? 1 : 0.35};"
										>
											<HoverImage
												src={getPlayerUrl(player.player_name)}
												alt={player.player_name}
												size={100}
											/>
											<span class="text-[14px] font-bold text-white">{player.player_name}</span>
											<span class="text-[12px] font-bold text-gain">{player.points ?? 0} pts</span>
										</button>
									{/each}
								</div>
							</div>
							<div class="mt-2 flex w-full max-w-105 flex-col gap-1">
								<input
									type="text"
									maxlength={120}
									placeholder="Optional trade note (max 120 chars)..."
									bind:value={utuNote}
									disabled={busy}
									class="sf-input h-8 w-full"
								/>
							</div>
						</div>
					{/if}

					<div class="flex items-center justify-center gap-5">
						<button
							type="button"
							class="btn-f w-25"
							disabled={busy || !utuCreateMyPlayer || !utuCreateTheirPlayer}
							onclick={confirmCreateRequest}
						>
							Confirm
						</button>
						<button
							type="button"
							class="btn-e w-25"
							onclick={() => {
								SoundManager.play('error');
								if (utuSelectedMate) {
									utuSelectedMate = null;
									utuCreateMyPlayer = null;
									utuCreateTheirPlayer = null;
									utuNote = '';
								} else {
									subView = 'utu';
								}
							}}
						>
							Back
						</button>
					</div>
				</div>
			{/if}
		</div>
	</div>

	<!-- bottom status bar -->
	<div
		class="flex h-7.5 shrink-0 items-center justify-center text-[16px] font-bold"
		style="color: {sessionStore.statusCode === 1
			? '#00ff0d'
			: sessionStore.statusCode === 2
				? '#FFD700'
				: '#FFFFFF'};"
	>
		{sessionStore.statusMessage}
	</div>
</div>

<ConfirmModal
	open={confirmModal.open}
	title={confirmModal.title}
	message={confirmModal.message}
	confirmText={confirmModal.confirmText}
	cancelText={confirmModal.cancelText}
	onConfirm={async () => {
		const fn = confirmModal.action;
		confirmModal.open = false;
		if (fn) await fn();
	}}
	onCancel={() => {
		const msg = confirmModal.cancelMessage;
		confirmModal.open = false;
		if (msg) sessionStore.setStatus(msg, 2);
	}}
/>
<!-- end of markup -->
