<script>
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

	let standings = $state(data.standings || []);
	let windows = $state(data.windows || []);
	let tradeHistory = $state(data.history || []);
	let tradeRequests = $state(data.requests || []);
	let poolPlayers = $state(data.pool_players || []);

	// sub-views: "main" | "utp" | "utu" | "utu_create" | "history"
	/** @type {'main' | 'utp' | 'utu' | 'utu_create' | 'history'} */
	let subView = $state('main');
	let nowMs = $state(Date.now());
	let busy = $state(false);

	// U2P state
	let utpSearch = $state('');
	let utpHoveredName = $state('Select a player');
	/** @type {import('$lib/types.js').PlayerRow | null} */
	let utpSelectedPool = $state(null);
	/** @type {import('$lib/types.js').StandingPlayer | null} */
	let utpSelectedMy = $state(null);

	// U2U create state
	/** @type {import('$lib/types.js').StandingEntry | null} */
	let utuSelectedMate = $state(null);
	/** @type {import('$lib/types.js').StandingPlayer | null} */
	let utuCreateMyPlayer = $state(null);
	/** @type {import('$lib/types.js').StandingPlayer | null} */
	let utuCreateTheirPlayer = $state(null);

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

	$effect(() => {
		standings = data.standings || [];
		windows = data.windows || [];
		tradeHistory = data.history || [];
		tradeRequests = data.requests || [];
		poolPlayers = data.pool_players || [];
	});

	async function refreshTrades() {
		/** @type {{ standings?: import('$lib/types.js').StandingEntry[], windows?: import('$lib/types.js').TradeWindow[], history?: import('$lib/types.js').TradeRow[], requests?: import('$lib/types.js').TradeRequest[], pool_players?: import('$lib/types.js').PlayerRow[] }} */
		const res = await apiRequest('/api/trades');
		standings = res.standings || [];
		windows = res.windows || [];
		tradeHistory = res.history || [];
		tradeRequests = res.requests || [];
		poolPlayers = res.pool_players || [];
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
		utpHoveredName = poolPlayers[0]?.name || 'Select a player';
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
						},
					});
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
<div class="flex-1 flex flex-col min-h-0">
	<div
		class="flex-1 flex flex-col min-h-0 px-4 sm:px-[50px] pt-[15px] gap-4 sm:gap-[30px] overflow-y-auto"
	>
		<!-- title row -->
		<div
			class="w-full max-w-[1100px] mx-auto flex flex-col md:grid md:grid-cols-3 items-center md:items-start gap-3 md:gap-5 shrink-0"
		>
			<div class="hidden md:block"></div>
			<h1 class="text-[36px] sm:text-[48px] md:text-[64px] font-bold text-center leading-none">
				Trades
			</h1>
			<div class="flex justify-center md:justify-end md:pr-[10px]">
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
			</div>
		</div>

		<!-- main content stack -->
		<div class="flex-1 flex flex-col min-h-0 max-w-[1100px] w-full mx-auto">
			{#if standings.length === 0}
				<div class="flex-1 flex items-center justify-center pb-[100px]">
					<p class="text-[16px] text-[#AAAAAA] text-center">
						You can't trade if you're not in a league!
					</p>
				</div>
			{:else if subView === 'history'}
				<!-- TRADE HISTORY -->
				<div class="flex-1 overflow-y-auto px-0 sm:px-[20px] pb-6 flex flex-col gap-[30px]">
					{#if tradeHistory.length === 0}
						<div class="flex-1 flex items-center justify-center pb-[100px]">
							<EmptyLogo />
						</div>
					{:else}
						{#each historyGroups as group (group.wid)}
							<div class="flex flex-col gap-3">
								<h2
									class="text-[18px] sm:text-[20px] font-bold text-white border-b border-[#333333] pb-1"
								>
									{group.header}
								</h2>
								<div class="border-2 border-[#444444] rounded-[4px] overflow-x-auto">
									<table class="w-full min-w-[540px] text-center border-collapse">
										<thead class="bg-card-bg border-b-2 border-[#444444]">
											<tr class="text-[14px] sm:text-[16px] font-bold text-white">
												<th class="py-2 px-3">Initiator</th>
												<th class="py-2 px-3">Out</th>
												<th class="py-2 px-3">In</th>
												<th class="py-2 px-3">Trade Partner</th>
												<th class="py-2 px-3">Date</th>
											</tr>
										</thead>
										<tbody>
											{#each group.rows as trade (trade.trade_id)}
												<tr class="border-b border-[#222222] h-[95px]">
													<td class="py-2 px-3">
														<div class="flex justify-center">
															<HoverImage
																src={getAvatarUrl(trade.initiator_id, sessionStore.avatarVersion)}
																alt={getUsername(trade.initiator_id)}
																size={75}
																hoverScale={1.0}
																tooltip={getUsername(trade.initiator_id)}
															/>
														</div>
													</td>
													<td class="py-2 px-3">
														<div class="flex justify-center">
															<HoverImage
																src={getPlayerUrl(trade.initiator_player)}
																alt={trade.initiator_player}
																size={75}
																hoverScale={1.0}
																tooltip={trade.initiator_player}
															/>
														</div>
													</td>
													<td class="py-2 px-3">
														<div class="flex justify-center">
															<HoverImage
																src={getPlayerUrl(trade.receiver_player)}
																alt={trade.receiver_player}
																size={75}
																hoverScale={1.0}
																tooltip={trade.receiver_player}
															/>
														</div>
													</td>
													<td class="py-2 px-3">
														{#if trade.receiver_id}
															<div class="flex justify-center">
																<HoverImage
																	src={getAvatarUrl(trade.receiver_id, sessionStore.avatarVersion)}
																	alt={getUsername(trade.receiver_id)}
																	size={75}
																	hoverScale={1.0}
																	tooltip={getUsername(trade.receiver_id)}
																/>
															</div>
														{:else}
															<span class="text-[#666666]">Pool</span>
														{/if}
													</td>
													<td class="py-2 px-3 text-[#666666]">
														{formatUtcTimestamp(trade.completed_at, 'trade')}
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
			{:else if !currentWindow || tradesRemaining === 0}
				<!-- COUNTDOWN PAGE -->
				<div class="flex-1 flex flex-col items-center justify-between py-4 gap-8">
					<div class="flex flex-col items-center gap-2">
						<div
							class="text-[22px] sm:text-[32px] font-bold text-white bg-badge-red px-[20px] py-[10px] rounded-[8px] text-center"
						>
							{countdownText}
						</div>
						<p class="text-[12px] text-[#AAAAAA] text-center">
							{#if currentWindow}
								You've used all your trades. Window closes {formatUtcTimestamp(
									currentWindow.end_date,
									'longMonthDay',
								)}, 00:00 UTC.
							{:else if nextWindow}
								Trade window opens at {formatUtcTimestamp(nextWindow.start_date, 'longMonthDay')} 00:00
								UTC.
							{:else}
								No upcoming trade windows.
							{/if}
						</p>
					</div>

					<div class="w-full max-w-[500px] flex flex-col gap-[8px] pb-4">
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
								class="rounded-[6px] border px-[15px] py-[10px] flex items-center justify-between"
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
				<div class="flex-1 flex flex-col justify-between pb-4">
					<div class="grid grid-cols-1 md:grid-cols-[1fr_1px_1fr] items-center gap-6 py-4">
						<div class="flex flex-col items-center gap-4 text-center p-2">
							<h2 class="text-[30px] sm:text-[48px] font-bold text-white leading-none">
								Market Trade
							</h2>
							<div class="w-[180px] sm:w-[250px] flex justify-center">
								<HoverImage
									src="/images/u2p.png"
									alt="Market Trade"
									size={250}
									hoverScale={1.08}
									onclick={goToUtp}
								/>
							</div>
							<p class="text-[14px] sm:text-[16px] text-[#AAAAAA] max-w-[340px]">
								Trade with any free player in the open player pool.
							</p>
							<div class="hidden md:block h-[22px]"></div>
						</div>

						<div class="hidden md:block w-[1px] h-[340px] bg-[#444444]"></div>

						<div class="flex flex-col items-center gap-4 text-center p-2">
							<h2 class="text-[30px] sm:text-[48px] font-bold text-white leading-none">
								Manager Trade
							</h2>
							<div class="w-[180px] sm:w-[250px] flex justify-center">
								<HoverImage
									src="/images/u2u.png"
									alt="Manager Trade"
									size={250}
									hoverScale={1.08}
									onclick={goToUtu}
								/>
							</div>
							<p class="text-[14px] sm:text-[16px] text-[#AAAAAA] max-w-[340px]">
								Accept, reject, and create trades for owned players.
							</p>
							<div
								class="h-[22px] px-[10px] py-[2px] rounded-[4px] border text-[11px] font-bold flex items-center justify-center"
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
						<div
							class="text-[16px] font-bold text-white bg-badge-red px-[10px] py-[5px] rounded-[8px]"
						>
							{tradesRemaining} trades remaining!
						</div>
						<div class="text-[12px] text-[#AAAAAA]">{windowEndText}</div>
					</div>
				</div>
			{:else if subView === 'utp'}
				<!-- U2P MARKET TRADE -->
				<div class="flex-1 flex flex-col justify-between gap-5 pb-4">
					<div class="flex flex-col items-center gap-[10px]">
						<input
							type="text"
							placeholder="Search players..."
							bind:value={utpSearch}
							readonly={utpSelectedPool !== null}
							class="sf-input w-[250px] h-[30px]"
						/>

						<div class="text-[20px] font-bold text-white text-center">
							{utpSelectedPool ? utpSelectedPool.name : utpHoveredName}
						</div>

						<UtpCarousel
							players={filteredPoolPlayers}
							selected={utpSelectedPool}
							onHover={(p) => {
								if (!utpSelectedPool) utpHoveredName = p ? p.name : 'Select a player';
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

					<div class="flex items-center justify-center gap-[20px] flex-wrap">
						{#each myTeamPlayers as player (player.player_name)}
							{const selected = $derived(utpSelectedMy?.player_name === player.player_name)}
							<button
								type="button"
								onclick={() => {
									utpSelectedMy = selected ? null : player;
								}}
								class="flex flex-col items-center gap-[5px] bg-transparent border-0 p-0 cursor-pointer transition-opacity"
								style="opacity: {selected || utpSelectedMy === null ? 1 : 0.35};"
							>
								<HoverImage
									src={getPlayerUrl(player.player_name)}
									alt={player.player_name}
									size={130}
								/>
								<span class="text-[16px] font-bold text-white">{player.player_name}</span>
								<span class="text-[12px] text-[#BBBBBB]">
									{formatUtcTimestamp(player.joined_at, 'date')}
								</span>
							</button>
						{/each}
					</div>

					<div class="flex items-center justify-center gap-[20px]">
						<button
							type="button"
							class="btn-f w-[100px]"
							disabled={busy || !utpSelectedPool || !utpSelectedMy}
							onclick={confirmUtpTrade}
						>
							Confirm
						</button>
						<button
							type="button"
							class="btn-e w-[100px]"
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
				<div class="flex-1 flex flex-col min-h-0 gap-[20px] pb-4">
					<div class="flex-1 grid grid-cols-1 md:grid-cols-[1fr_1px_1fr] gap-[20px] min-h-0">
						<!-- Incoming -->
						<div class="flex flex-col min-h-0 gap-[10px]">
							<h2 class="text-[24px] font-bold text-center">Incoming Requests</h2>
							<div class="flex-1 overflow-y-auto p-[15px] flex flex-col gap-[10px]">
								{#if incomingRequests.length === 0}
									<div class="flex-1 flex items-center justify-center">
										<EmptyLogo />
									</div>
								{:else}
									{#each incomingRequests as r (r.request_id)}
										<div
											class="bg-card-dark border border-[#333333] rounded-[8px] p-2.5 sm:p-[10px] flex flex-col gap-[8px]"
										>
											<div class="flex items-center justify-around gap-2 sm:gap-[10px]">
												<div class="flex flex-col items-center gap-1 w-[110px] sm:w-[140px]">
													<HoverImage
														src={getPlayerUrl(r.initiator_player)}
														alt={r.initiator_player}
														size={140}
													/>
													<div
														class="text-[14px] sm:text-[16px] font-bold text-[#36D136] text-center leading-tight"
													>
														You Get<br />{r.initiator_player}
													</div>
												</div>
												<div class="flex flex-col items-center gap-1 w-[110px] sm:w-[140px]">
													<HoverImage
														src={getPlayerUrl(r.receiver_player)}
														alt={r.receiver_player}
														size={140}
													/>
													<div
														class="text-[14px] sm:text-[16px] font-bold text-[#FF4545] text-center leading-tight"
													>
														You Give<br />{r.receiver_player}
													</div>
												</div>
											</div>

											<div class="flex items-center justify-center gap-[25px] pt-1">
												<div class="flex flex-col items-center gap-[5px]">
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
												<div class="flex flex-col gap-[10px]">
													<button
														type="button"
														class="btn-f w-[35px] h-[35px] p-0 flex items-center justify-center"
														onclick={() => acceptRequest(r)}
													>
														O
													</button>
													<button
														type="button"
														class="btn-e w-[35px] h-[35px] p-0 flex items-center justify-center"
														onclick={() => rejectRequest(r)}
													>
														X
													</button>
												</div>
											</div>
										</div>
									{/each}
								{/if}
							</div>
						</div>

						<div class="hidden md:block bg-[#444444]"></div>

						<!-- Outgoing -->
						<div class="flex flex-col min-h-0 gap-[10px]">
							<h2 class="text-[24px] font-bold text-center">Outgoing Requests</h2>
							<div class="flex-1 overflow-y-auto p-[15px] flex flex-col gap-[10px]">
								{#if outgoingRequests.length === 0}
									<div class="flex-1 flex items-center justify-center">
										<EmptyLogo />
									</div>
								{:else}
									{#each outgoingRequests as r (r.request_id)}
										<div
											class="bg-card-dark border border-[#333333] rounded-[8px] p-2.5 sm:p-[10px] flex flex-col gap-[8px]"
										>
											<div class="flex items-center justify-around gap-2 sm:gap-[10px]">
												<div class="flex flex-col items-center gap-1 w-[110px] sm:w-[140px]">
													<HoverImage
														src={getPlayerUrl(r.initiator_player)}
														alt={r.initiator_player}
														size={140}
													/>
													<div
														class="text-[14px] sm:text-[16px] font-bold text-[#FF4545] text-center leading-tight"
													>
														You Give<br />{r.initiator_player}
													</div>
												</div>
												<div class="flex flex-col items-center gap-1 w-[110px] sm:w-[140px]">
													<HoverImage
														src={getPlayerUrl(r.receiver_player)}
														alt={r.receiver_player}
														size={140}
													/>
													<div
														class="text-[14px] sm:text-[16px] font-bold text-[#36D136] text-center leading-tight"
													>
														You Get<br />{r.receiver_player}
													</div>
												</div>
											</div>

											<div class="flex items-center justify-center gap-[25px] pt-1">
												<div class="flex flex-col items-center gap-[5px]">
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
													class="btn-e w-[35px] h-[35px] p-0 flex items-center justify-center"
													onclick={() => cancelRequest(r)}
												>
													X
												</button>
											</div>
										</div>
									{/each}
								{/if}
							</div>
						</div>
					</div>

					<div class="flex items-center justify-center gap-[20px] shrink-0">
						<button type="button" class="btn-f w-[100px]" onclick={goToUtuCreate}> Request </button>
						<button
							type="button"
							class="btn-e w-[100px]"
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
				<div class="flex-1 flex flex-col justify-between gap-[20px] pb-4">
					{#if !utuSelectedMate}
						<div class="flex-1 flex flex-col items-center justify-center gap-[30px]">
							<h2 class="text-[24px] font-bold text-white">Select a trade partner</h2>
							<div class="flex flex-wrap items-center justify-center gap-[40px]">
								{#each standings.filter((m) => m.user_id !== myUserId) as mate (mate.user_id)}
									<button
										type="button"
										onclick={() => {
											utuSelectedMate = mate;
											utuCreateMyPlayer = null;
											utuCreateTheirPlayer = null;
											SoundManager.play('button');
										}}
										class="flex flex-col items-center gap-[10px] bg-transparent border-0 cursor-pointer p-0 text-white"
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
						<div class="flex-1 flex flex-col items-center justify-center gap-[20px]">
							<div class="flex flex-col items-center gap-[10px]">
								<h3 class="text-[18px] font-bold">{utuSelectedMate.user_name}'s Team</h3>
								<div class="flex flex-wrap items-center justify-center gap-[40px]">
									{#each utuSelectedMate.players || [] as player (player.player_name)}
										{const sel = $derived(utuCreateTheirPlayer?.player_name === player.player_name)}
										<button
											type="button"
											onclick={() => {
												utuCreateTheirPlayer = sel ? null : player;
											}}
											class="flex flex-col items-center gap-[5px] bg-transparent border-0 p-0 cursor-pointer transition-opacity"
											style="opacity: {sel || utuCreateTheirPlayer === null ? 1 : 0.35};"
										>
											<HoverImage
												src={getPlayerUrl(player.player_name)}
												alt={player.player_name}
												size={100}
											/>
											<span class="text-[14px] font-bold text-white">{player.player_name}</span>
										</button>
									{/each}
								</div>
							</div>

							<div class="flex flex-col items-center gap-[10px] mt-4">
								<h3 class="text-[18px] font-bold">Your Team</h3>
								<div class="flex flex-wrap items-center justify-center gap-[40px]">
									{#each myTeamPlayers as player (player.player_name)}
										{const sel = $derived(utuCreateMyPlayer?.player_name === player.player_name)}
										<button
											type="button"
											onclick={() => {
												utuCreateMyPlayer = sel ? null : player;
											}}
											class="flex flex-col items-center gap-[5px] bg-transparent border-0 p-0 cursor-pointer transition-opacity"
											style="opacity: {sel || utuCreateMyPlayer === null ? 1 : 0.35};"
										>
											<HoverImage
												src={getPlayerUrl(player.player_name)}
												alt={player.player_name}
												size={100}
											/>
											<span class="text-[14px] font-bold text-white">{player.player_name}</span>
										</button>
									{/each}
								</div>
							</div>
						</div>
					{/if}

					<div class="flex items-center justify-center gap-[20px]">
						<button
							type="button"
							class="btn-f w-[100px]"
							disabled={busy || !utuCreateMyPlayer || !utuCreateTheirPlayer}
							onclick={confirmCreateRequest}
						>
							Confirm
						</button>
						<button
							type="button"
							class="btn-e w-[100px]"
							onclick={() => {
								SoundManager.play('error');
								if (utuSelectedMate) {
									utuSelectedMate = null;
									utuCreateMyPlayer = null;
									utuCreateTheirPlayer = null;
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
		class="h-[30px] flex items-center justify-center text-[16px] font-bold shrink-0"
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
