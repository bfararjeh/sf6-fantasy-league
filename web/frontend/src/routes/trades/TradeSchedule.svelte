<script>
	import { formatUtcTimestamp } from '$lib/utils/misc.js';

	/**
	 * @type {{
	 *   windows?: import('$lib/types.js').TradeWindow[],
	 *   currentWindow?: import('$lib/types.js').TradeWindow | null,
	 *   nextWindow?: import('$lib/types.js').TradeWindow | null,
	 *   countdownText?: string,
	 *   pendingCount?: number,
	 *   nowMs?: number,
	 *   onViewRequests: () => void,
	 * }}
	 */
	let {
		windows = [],
		currentWindow = null,
		nextWindow = null,
		countdownText = '--d --h --m --s',
		pendingCount = 0,
		nowMs = Date.now(),
		onViewRequests,
	} = $props();
</script>

<!-- markup -->
<div class="flex flex-col gap-6">
	<section class="flex flex-col items-center gap-2 rounded-lg bg-tile-bg p-6 text-center">
		<p class="text-xs font-bold text-white/60 lg:text-sm">
			{#if currentWindow}
				Window Closes In
			{:else if nextWindow}
				Next Trade Window Opens In
			{:else}
				Season Trade Windows
			{/if}
		</p>

		<p
			class="text-3xl font-bold tabular-nums lg:text-5xl {currentWindow
				? 'text-gain'
				: 'text-white'}"
		>
			{countdownText}
		</p>

		<p class="text-xs text-white/60 lg:text-sm">
			{#if currentWindow}
				Closes {formatUtcTimestamp(currentWindow.end_date, 'longMonthDayTime')}
			{:else if nextWindow}
				Opens {formatUtcTimestamp(nextWindow.start_date, 'longMonthDayTime')}
			{:else}
				No upcoming trade windows.
			{/if}
		</p>

		{#if currentWindow && pendingCount > 0}
			<button type="button" class="btn-a mt-2 px-4" onclick={onViewRequests}>
				View Pending Requests ({pendingCount})
			</button>
		{/if}
	</section>

	{#if windows.length > 0}
		<section class="flex flex-col gap-3 rounded-lg bg-tile-bg p-4 lg:p-6">
			<h2 class="text-lg font-bold lg:text-xl">Trade Windows</h2>

			<div class="flex flex-col gap-1.5">
				{#each windows as w (w.id)}
					{const endMs = $derived(new Date(w.end_date).getTime())}
					{const isActive = $derived(Boolean(currentWindow && w.id === currentWindow.id))}
					{const isNext = $derived(Boolean(nextWindow && w.id === nextWindow.id))}
					{const isPast = $derived(endMs < nowMs)}

					<div
						class="flex items-center justify-between gap-4 rounded-md px-3.5 py-2.5 {isActive
							? 'bg-base'
							: 'bg-card-bg'}"
					>
						<span class="text-sm {isPast ? 'text-white/40' : 'font-bold text-white'}">
							{formatUtcTimestamp(w.start_date, 'monthDay')} -
							{formatUtcTimestamp(w.end_date, 'monthDayYear')}
						</span>

						{#if isActive}
							<span class="text-xs font-bold text-gain lg:text-sm">Active</span>
						{:else if isNext}
							<span class="text-xs font-bold text-highlight lg:text-sm">Next</span>
						{:else if isPast}
							<span class="text-xs text-white/35 lg:text-sm">Past</span>
						{/if}
					</div>
				{/each}
			</div>
		</section>
	{/if}
</div>
<!-- end of markup -->
