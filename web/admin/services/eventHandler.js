/**
 * @param {string} dateStr
 * @returns {{ yyyy: string, mm: string, dd: string }}
 */
function parseDateParts(dateStr) {
	const trimmed = String(dateStr ?? '').trim();

	// Accept DD-MM-YYYY (legacy CLI format) or YYYY-MM-DD (HTML <input type="date">)
	let match = trimmed.match(/^(\d{2})-(\d{2})-(\d{4})$/);
	if (match) {
		const [, dd, mm, yyyy] = match;
		return { yyyy, mm, dd };
	}

	match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
	if (match) {
		const [, yyyy, mm, dd] = match;
		return { yyyy, mm, dd };
	}

	throw new Error('Invalid date format. Use DD-MM-YYYY or YYYY-MM-DD.');
}

/**
 * @param {string} [offsetStr]
 * @returns {string}
 */
function normalizeUtcOffset(offsetStr) {
	const raw = String(offsetStr ?? '+00:00').trim();
	if (!raw || raw.toUpperCase() === 'Z' || raw === '0') {
		return '+00:00';
	}

	if (/^[+-]\d{2}:\d{2}$/.test(raw)) {
		return raw;
	}

	const intMatch = raw.match(/^([+-]?)(\d{1,2})$/);
	if (intMatch) {
		const sign = intMatch[1] || '+';
		const hours = intMatch[2].padStart(2, '0');
		return `${sign}${hours}:00`;
	}

	throw new Error('Invalid UTC offset. Use formats like +00:00, -08:00, or +09:00.');
}

/**
 * Converts start/end dates and a UTC offset into ISO-8601 boundary timestamps.
 *
 * @param {string} startDateStr
 * @param {string} endDateStr
 * @param {string} [utcOffset]
 * @returns {{ startWeekend: string, endDate: string }}
 */
export function buildEventTimestamps(startDateStr, endDateStr, utcOffset = '+00:00') {
	const start = parseDateParts(startDateStr);
	const end = parseDateParts(endDateStr);
	const offset = normalizeUtcOffset(utcOffset);

	const startWeekend = `${start.yyyy}-${start.mm}-${start.dd}T00:00:00${offset}`;
	const endDate = `${end.yyyy}-${end.mm}-${end.dd}T23:59:59${offset}`;

	if (Date.parse(endDate) < Date.parse(startWeekend)) {
		throw new Error('End date cannot be earlier than start date.');
	}

	return { startWeekend, endDate };
}

/**
 * @param {import('@supabase/supabase-js').SupabaseClient} client
 * @returns {Promise<Record<string, unknown>[]>}
 */
export async function listEvents(client) {
	const { data, error } = await client
		.from('events')
		.select('id, name, tier, start_weekend, end_date, image, complete')
		.order('start_weekend', { ascending: true });

	if (error) throw new Error(error.message);
	return data ?? [];
}

/**
 * @param {import('@supabase/supabase-js').SupabaseClient} client
 * @returns {Promise<Record<string, unknown>[]>}
 */
export async function listDistributions(client) {
	const { data, error } = await client
		.from('distributions')
		.select('tier, dist')
		.order('tier', { ascending: true });

	if (error) throw new Error(error.message);
	return data ?? [];
}

/**
 * Validates event fields, checks the distribution tier exists, and inserts a new event row.
 *
 * @param {import('@supabase/supabase-js').SupabaseClient} client
 * @param {{ name?: string, tier?: number | string, startDate?: string, endDate?: string, utcOffset?: string }} params
 * @returns {Promise<Record<string, unknown>>}
 */
export async function appendEvent(client, { name, tier, startDate, endDate, utcOffset }) {
	const trimmedName = String(name ?? '').trim();
	if (!trimmedName) {
		throw new Error('Event name is required.');
	}

	const numericTier = Number(tier);
	if (!Number.isInteger(numericTier) || numericTier <= 0) {
		throw new Error('Tier must be a positive integer.');
	}

	const { data: distRow, error: distErr } = await client
		.from('distributions')
		.select('tier')
		.eq('tier', numericTier)
		.maybeSingle();

	if (distErr) throw new Error(distErr.message);
	if (!distRow) {
		throw new Error(`Tier ${numericTier} does not exist in distributions.`);
	}

	const { startWeekend, endDate: parsedEndDate } = buildEventTimestamps(
		startDate || '',
		endDate || '',
		utcOffset,
	);

	const image = `${trimmedName.replace(/ /g, '_')}.webp`;

	const { data, error } = await client
		.from('events')
		.insert({
			name: trimmedName,
			tier: numericTier,
			start_weekend: startWeekend,
			end_date: parsedEndDate,
			image,
			complete: false,
		})
		.select('id, name, tier, start_weekend, end_date, image, complete')
		.single();

	if (error) throw new Error(error.message);
	return data;
}
