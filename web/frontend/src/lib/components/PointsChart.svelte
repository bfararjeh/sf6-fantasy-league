<script>
	import { sessionStore } from '$lib/controllers/session.svelte.js';
	import { SoundManager } from '$lib/controllers/soundManager.js';
	import { formatUtcTimestamp } from '$lib/utils/misc.js';

	/**
	 * @type {{
	 *   timeline?: import('$lib/types.js').TimelineEntry[],
	 *   joinedAt?: string,
	 *   activeIndex?: number | null,
	 *   onHover?: ((index: number | null) => void) | null,
	 * }}
	 */
	let { timeline = [], joinedAt = '', activeIndex = null, onHover = null } = $props();

	let mode = $state(/** @type {'cumulative' | 'per_event'} */ ('cumulative'));
	let localHover = $state(/** @type {number | null} */ (null));
	$effect(() => {
		void timeline;
		localHover = null;
	});
	let effectiveHover = $derived(onHover ? activeIndex : localHover);
	let hoveredEntry = $derived(
		effectiveHover !== null && effectiveHover !== undefined
			? timeline[effectiveHover] || null
			: null,
	);

	/** @param {number | null} idx */
	function setHover(idx) {
		if (onHover) {
			onHover(idx);
		} else {
			localHover = idx;
		}
	}

	let chartW = $state(720);
	let chartH = $state(340);
	let W = $derived(Math.max(320, Math.round(chartW || 720)));
	let H = $derived(Math.max(200, Math.round(chartH || 340)));
	const PAD_L = 48;
	const PAD_R = 24;
	const PAD_T = 24;
	const PAD_B = 34;
	const DAY_MS = 86400000;
	const MONTHS_SHORT = [
		'Jan',
		'Feb',
		'Mar',
		'Apr',
		'May',
		'Jun',
		'Jul',
		'Aug',
		'Sep',
		'Oct',
		'Nov',
		'Dec',
	];

	/**
	 * @param {number} maxVal
	 */
	function buildYAxis(maxVal) {
		const total = Math.max(maxVal, 1);
		const rawInterval = total / 4;
		const digits = String(Math.floor(rawInterval)).length;
		const magnitude = Math.pow(10, Math.max(0, digits - 1));
		const interval = Math.max(1, Math.round(rawInterval / magnitude) * magnitude);
		const maxY = interval * (Math.floor(total / interval) + 1);
		/** @param {number} val */
		const toY = (val) => PAD_T + (1 - val / maxY) * (H - PAD_T - PAD_B);
		const yTicks = [];
		for (let y = 0; y <= maxY; y += interval) {
			yTicks.push({ val: y, py: toY(y) });
		}
		return { toY, yTicks };
	}

	let cumulativeChart = $derived.by(() => {
		const season = sessionStore.season || 13;
		const { toY, yTicks } = buildYAxis(
			Math.max(0, ...timeline.map((e) => Number(e.points_after) || 0)),
		);

		const xStartMs = Date.UTC(2013 + season, 2, 1);
		const seasonEndMs = Date.UTC(2014 + season, 3, 1);
		const minEndMs = Date.UTC(2013 + season, 6, 1);
		const validEventMs = timeline
			.map((e) => new Date(e.event_date).getTime())
			.filter((ms) => Number.isFinite(ms));
		const latestEventMs = validEventMs.length ? Math.max(...validEventMs) : xStartMs;
		const earliestEventMs = validEventMs.length ? Math.min(...validEventMs) : null;
		const nowMs = Date.now();
		const xEndMs = Math.min(
			seasonEndMs,
			Math.max(minEndMs, latestEventMs + 30 * DAY_MS, nowMs + 30 * DAY_MS),
		);
		const totalDays = Math.max(1, (xEndMs - xStartMs) / DAY_MS);

		/**
		 * @param {Date | string | number} dtInput
		 * @returns {number}
		 */
		const dateToX = (dtInput) => {
			const ms =
				typeof dtInput === 'number'
					? dtInput
					: dtInput instanceof Date
						? dtInput.getTime()
						: new Date(dtInput).getTime();
			const safeMs = Number.isFinite(ms) ? ms : xStartMs;
			const clampedDays = Math.max(0, Math.min(totalDays, (safeMs - xStartMs) / DAY_MS));
			return PAD_L + (clampedDays * (W - PAD_L - PAD_R)) / totalDays;
		};

		/** @type {{ label: string, px: number }[]} */
		const xTicks = [];
		for (let m = 0; m <= 13; m++) {
			const month = ((3 + m - 1) % 12) + 1;
			const year = m < 10 ? 2013 + season : 2014 + season;
			const dt = new Date(Date.UTC(year, month - 1, 1));
			const ms = dt.getTime();
			if (ms >= xStartMs && ms <= xEndMs) {
				xTicks.push({ label: MONTHS_SHORT[dt.getUTCMonth()], px: dateToX(ms) });
			}
		}

		const parsedJoinedMs = joinedAt ? new Date(joinedAt).getTime() : xStartMs;
		const maxStartMs = earliestEventMs !== null ? Math.min(xEndMs, earliestEventMs) : xEndMs;
		const joinedMs = Math.max(
			xStartMs,
			Math.min(maxStartMs, Number.isFinite(parsedJoinedMs) ? parsedJoinedMs : xStartMs),
		);

		const startPt = { x: dateToX(joinedMs), y: toY(0) };
		const eventPts = timeline.map((entry, index) => ({
			index,
			x: dateToX(entry.event_date),
			y: toY(Number(entry.points_after) || 0),
			entry,
		}));

		const allPts = [startPt, ...eventPts];
		const polylinePoints = allPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
		const baseY = toY(0);
		const lastX = allPts[allPts.length - 1].x;
		const areaPoints = `${polylinePoints} ${lastX.toFixed(1)},${baseY.toFixed(1)} ${startPt.x.toFixed(1)},${baseY.toFixed(1)}`;
		const todayX = nowMs > xStartMs && nowMs < xEndMs ? dateToX(nowMs) : null;

		return { yTicks, xTicks, startPt, eventPts, polylinePoints, areaPoints, baseY, todayX };
	});

	let perEventChart = $derived.by(() => {
		const { toY, yTicks } = buildYAxis(
			Math.max(0, ...timeline.map((e) => Number(e.points_gained) || 0)),
		);
		const baseY = toY(0);
		const plotW = W - PAD_L - PAD_R;
		const count = timeline.length;
		const step = plotW / Math.max(count, 1);
		const barW = Math.min(56, Math.max(12, step * 0.55));
		const labelStride = count <= 10 ? 1 : Math.ceil(count / 8);

		const bars = timeline.map((entry, index) => {
			const cx = PAD_L + step * (index + 0.5);
			const by = toY(Number(entry.points_gained) || 0);
			return {
				index,
				cx,
				x: cx - barW / 2,
				y: by,
				w: barW,
				h: Math.max(2, baseY - by),
				showDate: index % labelStride === 0 || index === count - 1,
				dateLabel: formatUtcTimestamp(entry.event_date, 'monthDay'),
				entry,
			};
		});

		const total = timeline.reduce((s, e) => s + (e.points_gained || 0), 0);
		const avg = count ? Math.round((total / count) * 10) / 10 : 0;
		const avgY = toY(avg);

		return { yTicks, baseY, bars, avg, avgY, count };
	});
</script>

<!-- markup -->
<div class="flex h-72 flex-col rounded-lg bg-card-bg p-3 md:h-100 lg:p-4">
	<div class="flex items-center justify-between gap-2 pb-2">
		<p class="min-w-0 truncate text-xs font-bold lg:text-sm" title={hoveredEntry?.event_name || ''}>
			{#if hoveredEntry}
				<span class="text-white">{hoveredEntry.event_name}</span>
				<span class="font-normal text-white/60">#{hoveredEntry.rank}</span>
				<span class="text-gain">+{hoveredEntry.points_gained} pts</span>
			{:else}
				<span class="text-white/60">
					{mode === 'cumulative' ? 'Cumulative Points' : 'Points per Event'}
				</span>
			{/if}
		</p>

		<div class="flex shrink-0 gap-1 rounded-md bg-tile-bg p-0.5 text-xs font-bold">
			<button
				type="button"
				onclick={() => {
					mode = 'cumulative';
					SoundManager.play('button');
				}}
				class="cursor-pointer rounded-sm px-2.5 py-1 transition-colors {mode === 'cumulative'
					? 'bg-base text-white'
					: 'text-white/60 hover:text-white'}"
			>
				Cumulative
			</button>
			<button
				type="button"
				onclick={() => {
					mode = 'per_event';
					SoundManager.play('button');
				}}
				class="cursor-pointer rounded-sm px-2.5 py-1 transition-colors {mode === 'per_event'
					? 'bg-base text-white'
					: 'text-white/60 hover:text-white'}"
			>
				Per Event
			</button>
		</div>
	</div>

	<div class="min-h-0 w-full flex-1" bind:clientWidth={chartW} bind:clientHeight={chartH}>
		<svg viewBox="0 0 {W} {H}" class="size-full">
			{#if mode === 'cumulative'}
				{#each cumulativeChart.yTicks as tick (tick.val)}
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

				{#each cumulativeChart.xTicks as tick, i (i)}
					<text
						x={tick.px}
						y={H - PAD_B + 18}
						text-anchor="middle"
						fill="rgba(255,255,255,0.55)"
						font-size="11"
					>
						{tick.label}
					</text>
				{/each}

				{#if cumulativeChart.todayX !== null}
					<line
						x1={cumulativeChart.todayX}
						y1={PAD_T}
						x2={cumulativeChart.todayX}
						y2={cumulativeChart.baseY}
						stroke="rgba(255,255,255,0.22)"
						stroke-dasharray="4 4"
						stroke-width="1"
					/>
					<text
						x={cumulativeChart.todayX}
						y={PAD_T - 6}
						text-anchor="middle"
						fill="rgba(255,255,255,0.45)"
						font-size="10"
					>
						Today
					</text>
				{/if}

				{#if cumulativeChart.eventPts.length > 0}
					<polygon
						points={cumulativeChart.areaPoints}
						fill="var(--color-gain)"
						fill-opacity="0.12"
					/>
					<polyline
						points={cumulativeChart.polylinePoints}
						fill="none"
						stroke="var(--color-gain)"
						stroke-width="2.5"
					/>
				{/if}

				<circle
					cx={cumulativeChart.startPt.x}
					cy={cumulativeChart.startPt.y}
					r="3.5"
					fill="rgba(255,255,255,0.45)"
				/>

				{#each cumulativeChart.eventPts as pt (pt.index)}
					{const active = $derived(effectiveHover === pt.index)}
					{#if active}
						<line
							x1={pt.x}
							y1={PAD_T}
							x2={pt.x}
							y2={cumulativeChart.baseY}
							stroke="rgba(255,255,255,0.3)"
							stroke-dasharray="3 3"
							stroke-width="1"
						/>
						<circle cx={pt.x} cy={pt.y} r="9" fill="var(--color-gain)" fill-opacity="0.25" />
						<text
							x={pt.x}
							y={Math.max(PAD_T - 4, pt.y - 12)}
							text-anchor="middle"
							fill="#FFFFFF"
							font-size="11"
							font-weight="bold"
						>
							+{pt.entry.points_gained}
						</text>
					{/if}

					<g
						role="button"
						tabindex="0"
						aria-label="{pt.entry.event_name}: +{pt.entry.points_gained} points, rank #{pt.entry
							.rank}"
						class="cursor-pointer"
						onmouseenter={() => setHover(pt.index)}
						onmouseleave={() => {
							if (effectiveHover === pt.index) setHover(null);
						}}
						onfocus={() => setHover(pt.index)}
						onblur={() => {
							if (effectiveHover === pt.index) setHover(null);
						}}
						onclick={() => setHover(active ? null : pt.index)}
						onkeydown={(e) => {
							if (e.key === 'Enter' || e.key === ' ') {
								e.preventDefault();
								setHover(active ? null : pt.index);
							}
						}}
					>
						<circle cx={pt.x} cy={pt.y} r="16" fill="transparent" />
						<circle
							cx={pt.x}
							cy={pt.y}
							r={active ? 5.5 : 4}
							fill="#FFFFFF"
							stroke="var(--color-gain)"
							stroke-width={active ? 2.5 : 2}
						/>
					</g>
				{/each}
			{:else}
				{#each perEventChart.yTicks as tick (tick.val)}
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

				{#if perEventChart.count > 1}
					<line
						x1={PAD_L}
						y1={perEventChart.avgY}
						x2={W - PAD_R}
						y2={perEventChart.avgY}
						stroke="rgba(255,255,255,0.28)"
						stroke-dasharray="4 4"
						stroke-width="1"
					/>
					<text
						x={W - PAD_R}
						y={perEventChart.avgY - 5}
						text-anchor="end"
						fill="rgba(255,255,255,0.55)"
						font-size="10"
					>
						Avg {perEventChart.avg}
					</text>
				{/if}

				{#each perEventChart.bars as bar (bar.index)}
					{const active = $derived(effectiveHover === bar.index)}
					{const hasActive = $derived(effectiveHover !== null && effectiveHover !== undefined)}
					<g
						role="button"
						tabindex="0"
						aria-label="{bar.entry.event_name}: +{bar.entry.points_gained} points, rank #{bar.entry
							.rank}"
						class="cursor-pointer"
						onmouseenter={() => setHover(bar.index)}
						onmouseleave={() => {
							if (effectiveHover === bar.index) setHover(null);
						}}
						onfocus={() => setHover(bar.index)}
						onblur={() => {
							if (effectiveHover === bar.index) setHover(null);
						}}
						onclick={() => setHover(active ? null : bar.index)}
						onkeydown={(e) => {
							if (e.key === 'Enter' || e.key === ' ') {
								e.preventDefault();
								setHover(active ? null : bar.index);
							}
						}}
					>
						<rect
							x={bar.x}
							y={PAD_T}
							width={bar.w}
							height={perEventChart.baseY - PAD_T}
							fill="transparent"
						/>
						<rect
							x={bar.x}
							y={bar.y}
							width={bar.w}
							height={bar.h}
							rx="3"
							fill="var(--color-gain)"
							fill-opacity={active ? 1 : hasActive ? 0.35 : 0.8}
						/>
						{#if active}
							<text
								x={bar.cx}
								y={Math.max(PAD_T - 4, bar.y - 6)}
								text-anchor="middle"
								fill="#FFFFFF"
								font-size="11"
								font-weight="bold"
							>
								+{bar.entry.points_gained}
							</text>
						{:else if perEventChart.count <= 12}
							<text
								x={bar.cx}
								y={Math.max(PAD_T - 4, bar.y - 6)}
								text-anchor="middle"
								fill="rgba(255,255,255,0.65)"
								font-size="11"
								font-weight="bold"
							>
								#{bar.entry.rank}
							</text>
						{/if}
						{#if bar.showDate}
							<text
								x={bar.cx}
								y={H - PAD_B + 18}
								text-anchor="middle"
								fill="rgba(255,255,255,0.55)"
								font-size="11"
							>
								{bar.dateLabel}
							</text>
						{/if}
					</g>
				{/each}
			{/if}
		</svg>
	</div>
</div>
<!-- end of markup -->
