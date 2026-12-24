<script>
	import { sessionStore } from '$lib/controllers/session.svelte.js';

	/**
	 * @type {{
	 *   timeline?: import('$lib/types.js').TimelineEntry[],
	 *   joinedAt?: string,
	 * }}
	 */
	let { timeline = [], joinedAt = '' } = $props();

	const W = 720;
	const H = 400;
	const PAD_L = 55;
	const PAD_R = 30;
	const PAD_T = 30;
	const PAD_B = 45;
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

	let chart = $derived.by(() => {
		const season = sessionStore.season || 13;
		const yValues = [0, ...timeline.map((e) => e.points_after)];
		const total = Math.max(...yValues, 1);

		const rawInterval = total / 4;
		const digits = String(Math.floor(rawInterval)).length;
		const magnitude = Math.pow(10, Math.max(0, digits - 1));
		const interval = Math.max(1, Math.round(rawInterval / magnitude) * magnitude);
		const maxY = interval * (Math.floor(total / interval) + 1);

		/** @type {{ dt: Date, label: string }[]} */
		const xMonths = [];
		for (let m = 0; m < 13; m++) {
			const month = ((3 + m - 1) % 12) + 1;
			const year = m < 10 ? 2013 + season : 2014 + season;
			const dt = new Date(Date.UTC(year, month - 1, 1));
			xMonths.push({ dt, label: MONTHS_SHORT[dt.getUTCMonth()] });
		}

		const xStartMs = xMonths[0].dt.getTime();
		// Extend domain to April 1 of the closing year so mid-March Capcom Cup events sit inside the plot.
		const xEndMs = Date.UTC(2014 + season, 3, 1);
		const totalDays = (xEndMs - xStartMs) / 86400000;

		/**
		 * @param {Date | string} dtInput
		 * @returns {number}
		 */
		const dateToX = (dtInput) => {
			const ms = dtInput instanceof Date ? dtInput.getTime() : new Date(dtInput).getTime();
			const days = (ms - xStartMs) / 86400000;
			return PAD_L + (days * (W - PAD_L - PAD_R)) / totalDays;
		};

		/**
		 * @param {number} val
		 * @returns {number}
		 */
		const toY = (val) => PAD_T + (1 - val / maxY) * (H - PAD_T - PAD_B);

		const yTicks = [];
		for (let y = 0; y <= maxY; y += interval) {
			yTicks.push({ val: y, py: toY(y) });
		}

		const xTicks = xMonths.map((m) => ({
			label: m.label,
			px: dateToX(m.dt),
		}));

		const seasonStartMs = Date.UTC(2013 + season, 2, 1);
		const parsedJoinedMs = joinedAt ? new Date(joinedAt).getTime() : seasonStartMs;
		const joinedMs = Math.max(
			Number.isNaN(parsedJoinedMs) ? seasonStartMs : parsedJoinedMs,
			seasonStartMs,
		);

		const points = [
			{ x: dateToX(new Date(joinedMs)), y: toY(0), gained: null },
			...timeline.map((e) => ({
				x: dateToX(e.event_date),
				y: toY(e.points_after),
				gained: e.points_gained,
			})),
		];

		const polylinePoints = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

		return { yTicks, xTicks, points, polylinePoints };
	});
</script>

<!-- markup -->
<div class="w-full overflow-hidden rounded-md bg-card-bg">
	<svg
		viewBox="0 0 {W} {H}"
		class="block h-auto w-full md:h-100"
		preserveAspectRatio="xMidYMid meet"
	>
		<!-- y-axis grid lines + labels -->
		{#each chart.yTicks as tick (tick.val)}
			<line x1={PAD_L} y1={tick.py} x2={W - PAD_R} y2={tick.py} stroke="#222222" stroke-width="1" />
			<text x={PAD_L - 8} y={tick.py + 3} text-anchor="end" fill="#AAAAAA" font-size="10">
				{tick.val}
			</text>
		{/each}

		<!-- y-axis line -->
		<line x1={PAD_L} y1={PAD_T} x2={PAD_L} y2={H - PAD_B} stroke="#444444" stroke-width="1" />

		<!-- x-axis month labels -->
		{#each chart.xTicks as tick, i (i)}
			<text x={tick.px} y={H - PAD_B + 18} text-anchor="middle" fill="#AAAAAA" font-size="11">
				{tick.label}
			</text>
		{/each}

		<!-- connecting line -->
		{#if chart.points.length > 1}
			<polyline points={chart.polylinePoints} fill="none" stroke="#f24949" stroke-width="2" />
		{/if}

		<!-- dots + point labels -->
		{#each chart.points as pt, i (i)}
			<circle cx={pt.x} cy={pt.y} r="4" fill="#FFFFFF" stroke="#FFFFFF" stroke-width="1" />
			{#if i > 0 && pt.gained !== null}
				<text
					x={pt.x}
					y={pt.y - 11}
					text-anchor="middle"
					fill="#3EA702"
					font-size="12"
					font-weight="bold"
				>
					+{pt.gained}
				</text>
			{/if}
		{/each}
	</svg>
</div>
<!-- end of markup -->
