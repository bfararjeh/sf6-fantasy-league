<script>
	import { SoundManager } from '$lib/controllers/soundManager.js';
	import { formatUtcTimestamp } from '$lib/utils/misc.js';

	/** @type {{ race: import('$lib/types.js').LeagueAnalyticsPayload['league_race'] }} */
	let { race } = $props();

	const SERIES_COLORS = [
		'var(--color-gain)',
		'var(--color-highlight)',
		'var(--color-forfeit)',
		'var(--color-btn-primary-active)',
		'var(--color-rank-silver)',
	];

	let chartW = $state(720);
	let chartH = $state(340);
	let W = $derived(Math.max(320, Math.round(chartW || 720)));
	let H = $derived(Math.max(220, Math.round(chartH || 340)));
	const PAD_L = 48;
	const PAD_R = 24;
	const PAD_T = 24;
	const PAD_B = 34;

	let hoveredEventIndex = $state(/** @type {number | null} */ (null));
	let focusedTeamKey = $state(/** @type {string | null} */ (null));

	$effect(() => {
		void race;
		hoveredEventIndex = null;
		focusedTeamKey = null;
	});

	let chart = $derived.by(() => {
		const events = race?.events || [];
		const teams = race?.teams || [];
		const maxSeriesVal = Math.max(
			1,
			...teams.flatMap((t) => (t.series || []).map((v) => Number(v) || 0)),
		);
		const rawInterval = maxSeriesVal / 4;
		const digits = String(Math.floor(rawInterval)).length;
		const magnitude = Math.pow(10, Math.max(0, digits - 1));
		const interval = Math.max(1, Math.round(rawInterval / magnitude) * magnitude);
		const maxY = interval * (Math.floor(maxSeriesVal / interval) + 1);

		/** @param {number} val */
		const toY = (val) => PAD_T + (1 - val / maxY) * (H - PAD_T - PAD_B);
		const yTicks = [];
		for (let y = 0; y <= maxY; y += interval) {
			yTicks.push({ val: y, py: toY(y) });
		}

		const plotW = W - PAD_L - PAD_R;
		const count = events.length;
		const labelStride = count <= 8 ? 1 : Math.ceil(count / 7);

		/** @param {number} idx */
		const toX = (idx) => (count <= 1 ? PAD_L + plotW / 2 : PAD_L + (idx * plotW) / (count - 1));

		const eventCols = events.map((ev, idx) => {
			const cx = toX(idx);
			const prevX = idx === 0 ? PAD_L : (toX(idx - 1) + cx) / 2;
			const nextX = idx === count - 1 ? W - PAD_R : (cx + toX(idx + 1)) / 2;
			return {
				index: idx,
				cx,
				hitX: prevX,
				hitW: Math.max(8, nextX - prevX),
				showLabel: idx % labelStride === 0 || idx === count - 1,
				dateLabel: formatUtcTimestamp(ev.start_weekend, 'monthDay'),
				event: ev,
			};
		});

		const lines = teams.map((team, tIdx) => {
			const color = SERIES_COLORS[tIdx % SERIES_COLORS.length];
			const numericSeries = (team.series || []).map((v) => Number(v) || 0);
			const pts = numericSeries.map((val, idx) => ({
				x: toX(idx),
				y: toY(val),
				val,
			}));
			return {
				key: team.user_id || team.team_name,
				user_id: team.user_id,
				team_name: team.team_name,
				manager_name: team.manager_name,
				series: numericSeries,
				color,
				pts,
				polylinePoints: pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
			};
		});

		return { yTicks, baseY: toY(0), eventCols, lines };
	});

	let hoveredEvent = $derived(
		hoveredEventIndex !== null ? chart.eventCols[hoveredEventIndex]?.event || null : null,
	);
</script>

<!-- markup -->
<div class="flex flex-col gap-3 rounded-lg bg-tile-bg p-4 lg:p-6">
	<div class="flex flex-wrap items-center justify-between gap-3">
		<p class="min-w-0 truncate text-lg font-bold lg:text-xl">
			{#if hoveredEvent}
				<span>{hoveredEvent.name}</span>
				<span class="pl-2 text-xs font-normal text-white/60 lg:text-sm">
					{formatUtcTimestamp(hoveredEvent.start_weekend, 'monthDayYear')}
				</span>
			{:else}
				<span>Season Race</span>
			{/if}
		</p>

		<div class="flex flex-wrap items-center gap-2">
			{#each chart.lines as line (line.key)}
				{const isFocused = $derived(focusedTeamKey === line.key)}
				{const scoreAtHover = $derived(
					hoveredEventIndex !== null ? (line.series[hoveredEventIndex] ?? 0) : null,
				)}
				<button
					type="button"
					aria-pressed={isFocused}
					onclick={() => {
						focusedTeamKey = isFocused ? null : line.key;
						SoundManager.play('button');
					}}
					class="flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-bold transition-colors {isFocused
						? 'border-white/50 bg-base text-white'
						: 'border-white/10 bg-card-bg text-white/80 hover:border-white/30 hover:text-white'}"
				>
					<svg viewBox="0 0 10 10" class="size-2.5 shrink-0">
						<circle cx="5" cy="5" r="5" fill={line.color} />
					</svg>
					<span class="max-w-32 truncate">{line.team_name}</span>
					{#if scoreAtHover !== null}
						<span class="text-white/60 tabular-nums">{scoreAtHover}</span>
					{/if}
				</button>
			{/each}
		</div>
	</div>

	<div class="h-80 w-full rounded-md bg-card-bg p-2 lg:h-96 lg:p-3">
		<div class="size-full" bind:clientWidth={chartW} bind:clientHeight={chartH}>
			<svg viewBox="0 0 {W} {H}" class="size-full">
				{#each chart.yTicks as tick (tick.val)}
					<line
						x1={PAD_L}
						y1={tick.py}
						x2={W - PAD_R}
						y2={tick.py}
						stroke="rgba(255,255,255,0.08)"
						stroke-dasharray={tick.val === 0 ? undefined : '4 4'}
						stroke-width="1"
					/>
					<text
						x={PAD_L - 8}
						y={tick.py + 4}
						text-anchor="end"
						fill="rgba(255,255,255,0.55)"
						font-size="11"
					>
						{tick.val}
					</text>
				{/each}

				<line
					x1={PAD_L}
					y1={PAD_T}
					x2={PAD_L}
					y2={H - PAD_B}
					stroke="rgba(255,255,255,0.18)"
					stroke-width="1"
				/>

				{#each chart.eventCols as col (col.event.id)}
					{#if col.showLabel}
						<text
							x={col.cx}
							y={H - PAD_B + 18}
							text-anchor="middle"
							fill="rgba(255,255,255,0.55)"
							font-size="11"
						>
							{col.dateLabel}
						</text>
					{/if}
				{/each}

				{#if hoveredEventIndex !== null && chart.eventCols[hoveredEventIndex]}
					<line
						x1={chart.eventCols[hoveredEventIndex].cx}
						y1={PAD_T}
						x2={chart.eventCols[hoveredEventIndex].cx}
						y2={chart.baseY}
						stroke="rgba(255,255,255,0.28)"
						stroke-dasharray="3 3"
						stroke-width="1"
					/>
				{/if}

				{#each chart.lines as line (line.key)}
					{const dimmed = $derived(Boolean(focusedTeamKey && focusedTeamKey !== line.key))}
					{#if line.pts.length > 1}
						<polyline
							points={line.polylinePoints}
							fill="none"
							stroke={line.color}
							stroke-width={focusedTeamKey === line.key ? 3 : 2}
							stroke-opacity={dimmed ? 0.25 : 1}
						/>
					{/if}
					{#each line.pts as pt, pIdx (pIdx)}
						<circle
							cx={pt.x}
							cy={pt.y}
							r={hoveredEventIndex === pIdx ? 5 : 3}
							fill={line.color}
							fill-opacity={dimmed ? 0.25 : 1}
						/>
					{/each}
				{/each}

				{#each chart.eventCols as col (col.event.id)}
					<g
						role="button"
						tabindex="0"
						aria-label={col.event.name}
						class="cursor-pointer"
						onmouseenter={() => (hoveredEventIndex = col.index)}
						onmouseleave={() => {
							if (hoveredEventIndex === col.index) hoveredEventIndex = null;
						}}
						onfocus={() => (hoveredEventIndex = col.index)}
						onblur={() => {
							if (hoveredEventIndex === col.index) hoveredEventIndex = null;
						}}
						onclick={() => (hoveredEventIndex = hoveredEventIndex === col.index ? null : col.index)}
						onkeydown={(e) => {
							if (e.key === 'Enter' || e.key === ' ') {
								e.preventDefault();
								hoveredEventIndex = hoveredEventIndex === col.index ? null : col.index;
							}
						}}
					>
						<rect
							x={col.hitX}
							y={PAD_T}
							width={col.hitW}
							height={H - PAD_T - PAD_B}
							fill="transparent"
						/>
					</g>
				{/each}
			</svg>
		</div>
	</div>
</div>
<!-- end of markup -->
