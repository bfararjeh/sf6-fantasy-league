<script>
	import { untrack } from 'svelte';
	import { goto, invalidateAll } from '$app/navigation';
	import ConfirmModal from '$lib/components/ConfirmModal.svelte';
	import LeagueDropdown from '$lib/components/LeagueDropdown.svelte';
	import { apiRequest } from '$lib/controllers/apiClient.js';
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';
	import { formatCountdown, formatUtcTimestamp } from '$lib/utils/misc.js';
	import ManagerTrades from './ManagerTrades.svelte';
	import MarketTrade from './MarketTrade.svelte';
	import TradeHistory from './TradeHistory.svelte';
	import TradeSchedule from './TradeSchedule.svelte';
	import {
		buildHistoryGroups,
		countRemainingTrades,
		findCurrentWindow,
		findNextWindow,
		findUsername,
		getCountdownText,
		pickDefaultTab,
		withLeagueQuery,
	} from './tradesHelpers.js';

	/** @type {{ data: import('./$types').PageData }} */
	let { data } = $props();

	/**
	 * @typedef {{
	 *   in_league?: boolean,
	 *   draft_complete?: boolean,
	 *   standings?: import('$lib/types.js').StandingEntry[],
	 *   windows?: import('$lib/types.js').TradeWindow[],
	 *   history?: import('$lib/types.js').TradeRow[],
	 *   requests?: import('$lib/types.js').TradeRequest[],
	 *   pool_players?: import('$lib/types.js').PlayerRow[],
	 * }} TradesBundleOverride
	 */

	let liveBundle = $state(/** @type {TradesBundleOverride | null} */ (null));
	let liveLoadError = $state(/** @type {string | null} */ (null));

	$effect(() => {
		void data;
		liveBundle = null;
		liveLoadError = null;
	});

	let standings = $derived(liveBundle?.standings ?? data.standings ?? []);
	let inLeague = $derived(liveBundle?.in_league ?? data.in_league ?? standings.length > 0);
	let draftComplete = $derived(Boolean(liveBundle?.draft_complete ?? data.draft_complete));
	let windows = $derived(liveBundle?.windows ?? data.windows ?? []);
	let tradeHistory = $derived(liveBundle?.history ?? data.history ?? []);
	let tradeRequests = $derived(liveBundle?.requests ?? data.requests ?? []);
	let poolPlayers = $derived(liveBundle?.pool_players ?? data.pool_players ?? []);
	let loadError = $derived(liveLoadError ?? data.loadError ?? null);

	let myLeagues = $derived(
		sessionStore.leagues?.length ? sessionStore.leagues : data.leagues || [],
	);
	let currentLeagueId = $derived(
		data.leagueId || sessionStore.activeLeagueId || myLeagues[0]?.league_id || null,
	);

	/** @type {'market' | 'manager' | 'schedule' | 'history'} */
	let activeTab = $state('schedule');
	let nowMs = $state(Date.now());
	let busy = $state(false);
	/** @type {{ text: string, tone: 'ok' | 'err', scope: 'market' | 'composer' | 'incoming' | 'outgoing' } | null} */
	let feedback = $state(null);

	let confirmModal = $state({
		open: false,
		title: '',
		message: '',
		confirmText: 'Confirm',
		cancelText: 'Cancel',
		action: /** @type {(() => Promise<void>) | null} */ (null),
	});

	$effect(() => {
		const id = setInterval(() => {
			nowMs = Date.now();
		}, 1000);
		return () => clearInterval(id);
	});

	let myUserId = $derived(sessionStore.userId);
	let myTeamPlayers = $derived(standings.find((t) => t.user_id === myUserId)?.players || []);

	let currentWindow = $derived(findCurrentWindow(windows, nowMs));
	let nextWindow = $derived(findNextWindow(windows, nowMs));
	let tradesRemaining = $derived(countRemainingTrades(currentWindow, tradeHistory, myUserId));

	/** @type {string | null | undefined} */
	let prevLeagueId = undefined;
	/** @type {number | null | undefined} */
	let lastActiveWindowId = undefined;

	$effect(() => {
		const lid = currentLeagueId;
		const activeId = currentWindow ? currentWindow.id : null;
		if (prevLeagueId === undefined) {
			prevLeagueId = lid;
			lastActiveWindowId = activeId;
			untrack(() => {
				activeTab = pickDefaultTab(Boolean(activeId), tradesRemaining, tradeRequests.length);
			});
			return;
		}
		if (prevLeagueId !== lid) {
			prevLeagueId = lid;
			lastActiveWindowId = activeId;
			untrack(() => {
				feedback = null;
				confirmModal.open = false;
				activeTab = pickDefaultTab(Boolean(activeId), tradesRemaining, tradeRequests.length);
			});
			return;
		}
		if (lastActiveWindowId !== activeId) {
			lastActiveWindowId = activeId;
			untrack(() => {
				if (!activeId && (activeTab === 'market' || activeTab === 'manager')) {
					activeTab = 'schedule';
				} else if (activeId && activeTab === 'schedule') {
					activeTab = pickDefaultTab(true, tradesRemaining, tradeRequests.length);
				}
				refreshTrades().catch(() => {});
			});
		}
	});

	let availableTabs = $derived.by(() => {
		/** @type {{ id: 'market' | 'manager' | 'schedule' | 'history', label: string }[]} */
		const tabs = [];
		if (currentWindow) {
			tabs.push({ id: 'market', label: 'Free Agents' });
			tabs.push({
				id: 'manager',
				label:
					tradeRequests.length > 0 ? `Manager Trades (${tradeRequests.length})` : 'Manager Trades',
			});
		}
		tabs.push({ id: 'schedule', label: 'Schedule' });
		tabs.push({ id: 'history', label: 'History' });
		return tabs;
	});

	let effectiveTab = $derived(
		availableTabs.some((t) => t.id === activeTab) ? activeTab : availableTabs[0]?.id || 'schedule',
	);

	let countdownText = $derived(getCountdownText(currentWindow, nextWindow, nowMs));
	let windowEndText = $derived.by(() => {
		if (!currentWindow) return '';
		const total = Math.floor((new Date(currentWindow.end_date).getTime() - nowMs) / 1000);
		return total <= 0 ? 'Window closing...' : `Closes in ${formatCountdown(total)}`;
	});

	let incomingRequests = $derived(tradeRequests.filter((r) => r.receiver_id === myUserId));
	let outgoingRequests = $derived(tradeRequests.filter((r) => r.initiator_id === myUserId));
	let historyGroups = $derived(buildHistoryGroups(windows, tradeHistory));

	$effect(() => {
		if (feedback?.tone !== 'ok') return;
		const t = setTimeout(() => {
			feedback = null;
		}, 3000);
		return () => clearTimeout(t);
	});

	let tradesRefreshSeq = 0;

	async function refreshTrades() {
		const seq = ++tradesRefreshSeq;
		const reqLid = currentLeagueId ?? null;
		/** @type {TradesBundleOverride} */
		const res = await apiRequest(withLeagueQuery('/api/trades', currentLeagueId));
		if (seq !== tradesRefreshSeq || (reqLid && currentLeagueId !== reqLid)) return;
		liveLoadError = null;
		liveBundle = res;
	}

	/**
	 * @param {{
	 *   title: string,
	 *   message: string,
	 *   confirmText: string,
	 *   cancelText?: string,
	 *   scope: 'market' | 'composer' | 'incoming' | 'outgoing',
	 *   okScope?: 'market' | 'composer' | 'incoming' | 'outgoing',
	 *   okText: string,
	 *   errPrefix: string,
	 *   run: () => Promise<unknown>,
	 * }} opts
	 */
	function openTradeConfirm(opts) {
		SoundManager.play('prompt');
		feedback = null;
		confirmModal = {
			open: true,
			title: opts.title,
			message: opts.message,
			confirmText: opts.confirmText,
			cancelText: opts.cancelText || 'Cancel',
			action: async () => {
				busy = true;
				try {
					await opts.run();
					await refreshTrades();
					SoundManager.play('success');
					feedback = { text: opts.okText, tone: 'ok', scope: opts.okScope ?? opts.scope };
				} catch (err) {
					SoundManager.play('error');
					const msg = err instanceof Error ? err.message : String(err);
					feedback = { text: `${opts.errPrefix}: ${msg}`, tone: 'err', scope: opts.scope };
				} finally {
					busy = false;
				}
			},
		};
	}

	/**
	 * @param {string} myPlayerName
	 * @param {string} poolPlayerName
	 */
	function confirmMarketTrade(myPlayerName, poolPlayerName) {
		openTradeConfirm({
			title: 'Confirm Trade',
			message: `Drop ${myPlayerName} and sign ${poolPlayerName} from the free agent pool?`,
			confirmText: 'Confirm Trade',
			scope: 'market',
			okText: `Signed ${poolPlayerName}.`,
			errPrefix: 'Failed to trade player',
			run: () =>
				apiRequest(withLeagueQuery('/api/trades/pool', currentLeagueId), {
					method: 'POST',
					body: { give_player: myPlayerName, receive_player: poolPlayerName },
				}),
		});
	}

	/**
	 * @param {import('$lib/types.js').StandingEntry} mate
	 * @param {string} myName
	 * @param {string} theirName
	 * @param {string | null} note
	 * @param {() => void} onSent
	 */
	function confirmCreateOffer(mate, myName, theirName, note, onSent) {
		openTradeConfirm({
			title: 'Send Trade Offer',
			message: `Offer ${myName} to ${mate.user_name} in exchange for ${theirName}?`,
			confirmText: 'Send Offer',
			scope: 'composer',
			okScope: 'outgoing',
			okText: `Trade offer sent to ${mate.user_name}.`,
			errPrefix: 'Failed to send offer',
			run: async () => {
				await apiRequest(withLeagueQuery('/api/trades/request', currentLeagueId), {
					method: 'POST',
					body: {
						receiver_id: mate.user_id,
						initiator_player: myName,
						receiver_player: theirName,
						note,
					},
				});
				onSent();
			},
		});
	}

	/** @param {import('$lib/types.js').TradeRequest} r */
	function acceptRequest(r) {
		openTradeConfirm({
			title: 'Accept Trade',
			message: `Accept ${findUsername(standings, r.initiator_id)}'s offer of ${r.initiator_player} for ${r.receiver_player}?`,
			confirmText: 'Accept',
			scope: 'incoming',
			okText: 'Trade accepted.',
			errPrefix: 'Failed to accept trade',
			run: () =>
				apiRequest(withLeagueQuery(`/api/trades/request/${r.request_id}/accept`, currentLeagueId), {
					method: 'POST',
				}),
		});
	}

	/** @param {import('$lib/types.js').TradeRequest} r */
	function rejectRequest(r) {
		openTradeConfirm({
			title: 'Reject Trade',
			message: `Reject ${findUsername(standings, r.initiator_id)}'s offer of ${r.initiator_player} for ${r.receiver_player}?`,
			confirmText: 'Reject',
			scope: 'incoming',
			okText: 'Trade rejected.',
			errPrefix: 'Failed to reject trade',
			run: () =>
				apiRequest(withLeagueQuery(`/api/trades/request/${r.request_id}/reject`, currentLeagueId), {
					method: 'POST',
				}),
		});
	}

	/** @param {import('$lib/types.js').TradeRequest} r */
	function cancelRequest(r) {
		openTradeConfirm({
			title: 'Cancel Request',
			message: `Cancel your offer of ${r.initiator_player} for ${r.receiver_player}?`,
			confirmText: 'Cancel Offer',
			cancelText: 'Back',
			scope: 'outgoing',
			okText: 'Offer cancelled.',
			errPrefix: 'Failed to cancel offer',
			run: () =>
				apiRequest(withLeagueQuery(`/api/trades/request/${r.request_id}`, currentLeagueId), {
					method: 'DELETE',
				}),
		});
	}

	/** @param {string} leagueId */
	async function switchLeague(leagueId) {
		SoundManager.play('loaded');
		await goto(`/trades?league_id=${encodeURIComponent(leagueId)}`, { invalidateAll: true });
	}
</script>

<!-- markup -->
<div class="mb-10 flex flex-col gap-6 p-4 lg:gap-8 lg:p-6">
	<header
		class="flex flex-col gap-4 border-b border-white/10 pb-6 lg:flex-row lg:items-center lg:justify-between lg:pb-8"
	>
		<div class="min-w-0">
			<h1 class="min-w-0 text-2xl font-bold wrap-break-word lg:text-4xl 2xl:text-5xl">
				{currentWindow ? 'Trade Window Live!' : 'Trades'}
			</h1>
			{#if !loadError && inLeague && draftComplete}
				<p class="mt-1 text-xs text-white/60 lg:text-sm">
					{#if currentWindow}
						{tradesRemaining} of 2 trades remaining - {windowEndText}
					{:else if nextWindow}
						Next window opens {formatUtcTimestamp(nextWindow.start_date, 'longMonthDayTime')}
					{:else}
						No upcoming trade windows
					{/if}
				</p>
			{/if}
		</div>

		{#if myLeagues.length > 1}
			<LeagueDropdown leagues={myLeagues} {currentLeagueId} onSelect={switchLeague} />
		{/if}
	</header>

	{#if loadError}
		<section class="flex flex-col items-center gap-4 rounded-lg bg-tile-bg px-6 py-12 text-center">
			<p class="text-sm text-forfeit lg:text-lg">{loadError}</p>
			<button
				type="button"
				class="btn-a px-6"
				onclick={() => {
					SoundManager.play('button');
					invalidateAll();
				}}
			>
				Retry
			</button>
		</section>
	{:else if !inLeague}
		<section class="flex flex-col items-center gap-4 rounded-lg bg-tile-bg px-6 py-14 text-center">
			<img src="/images/logo.png" alt="Trades" class="size-20 object-contain lg:size-24" />
			<p class="text-sm text-white/60 lg:text-lg">Join or create a league to start trading.</p>
			<a href="/league/new" class="btn-a px-5" onclick={() => SoundManager.play('loaded')}>
				Create or Join League
			</a>
		</section>
	{:else if !draftComplete}
		<section class="flex flex-col items-center gap-4 rounded-lg bg-tile-bg px-6 py-14 text-center">
			<img src="/images/logo.png" alt="Trades" class="size-20 object-contain lg:size-24" />
			<p class="text-sm text-white/60 lg:text-lg">
				Complete your league draft before trading opens.
			</p>
			<a
				href={currentLeagueId
					? `/league?league_id=${encodeURIComponent(currentLeagueId)}`
					: '/league'}
				class="btn-a px-5"
				onclick={() => SoundManager.play('loaded')}
			>
				Go to League
			</a>
		</section>
	{:else}
		<div
			class="flex w-full flex-nowrap items-center overflow-x-auto rounded-md bg-tile-bg p-1 sm:w-fit"
		>
			{#each availableTabs as tab (tab.id)}
				<button
					type="button"
					aria-pressed={effectiveTab === tab.id}
					onclick={() => {
						activeTab = tab.id;
						feedback = null;
						SoundManager.play('button');
					}}
					class="flex-auto cursor-pointer rounded px-2 py-1.5 text-center text-2xs font-bold whitespace-nowrap transition-colors sm:flex-none sm:px-4 sm:text-xs lg:text-sm {effectiveTab ===
					tab.id
						? 'bg-btn-primary text-white'
						: 'text-white/60 hover:text-white'}"
				>
					{tab.label}
				</button>
			{/each}
		</div>

		{#if effectiveTab === 'market'}
			<MarketTrade
				{myTeamPlayers}
				{poolPlayers}
				{tradesRemaining}
				{busy}
				{feedback}
				onSubmitTrade={confirmMarketTrade}
			/>
		{:else if effectiveTab === 'manager'}
			<ManagerTrades
				{myUserId}
				{myTeamPlayers}
				{standings}
				{incomingRequests}
				{outgoingRequests}
				{tradesRemaining}
				{busy}
				{feedback}
				onCreateOffer={confirmCreateOffer}
				onAccept={acceptRequest}
				onReject={rejectRequest}
				onCancel={cancelRequest}
			/>
		{:else if effectiveTab === 'schedule'}
			<TradeSchedule
				{windows}
				{currentWindow}
				{nextWindow}
				{countdownText}
				pendingCount={tradeRequests.length}
				{nowMs}
				onViewRequests={() => {
					activeTab = 'manager';
					SoundManager.play('button');
				}}
			/>
		{:else if effectiveTab === 'history'}
			<TradeHistory {historyGroups} {standings} {myUserId} />
		{/if}
	{/if}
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
		confirmModal.open = false;
	}}
/>
<!-- end of markup -->
