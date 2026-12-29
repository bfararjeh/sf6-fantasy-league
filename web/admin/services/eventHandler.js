import sharp from 'sharp';

/**
 * @param {string} dateStr
 * @returns {{ yyyy: string, mm: string, dd: string }}
 */
function parseDateParts(dateStr) {
	const trimmed = String(dateStr ?? '').trim();

	// Accept DD-MM-YYYY (legacy CLI format) or YYYY-MM-DD (HTML <input type="date">)
	let yyyy = '';
	let mm = '';
	let dd = '';
	let match = trimmed.match(/^(\d{2})-(\d{2})-(\d{4})$/);
	if (match) {
		[, dd, mm, yyyy] = match;
	} else {
		match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
		if (match) {
			[, yyyy, mm, dd] = match;
		}
	}

	if (!yyyy) {
		throw new Error('Invalid date format. Use DD-MM-YYYY or YYYY-MM-DD.');
	}

	const y = Number(yyyy);
	const m = Number(mm);
	const d = Number(dd);
	const check = new Date(Date.UTC(y, m - 1, d));
	if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) {
		throw new Error(`Invalid calendar date "${trimmed}".`);
	}
	return { yyyy, mm, dd };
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

	let sign = '+';
	let hoursNum = 0;
	let minsNum = 0;
	const fullMatch = raw.match(/^([+-])(\d{2}):(\d{2})$/);
	if (fullMatch) {
		sign = fullMatch[1];
		hoursNum = Number(fullMatch[2]);
		minsNum = Number(fullMatch[3]);
	} else {
		const intMatch = raw.match(/^([+-]?)(\d{1,2})$/);
		if (!intMatch) {
			throw new Error('Invalid UTC offset. Use formats like +00:00, -08:00, or +09:00.');
		}
		sign = intMatch[1] || '+';
		hoursNum = Number(intMatch[2]);
	}

	if (
		minsNum > 59 ||
		hoursNum > 14 ||
		(hoursNum === 14 && minsNum > 0) ||
		(sign === '-' && (hoursNum > 12 || (hoursNum === 12 && minsNum > 0)))
	) {
		throw new Error('Invalid UTC offset. Offset must be between -12:00 and +14:00.');
	}

	return `${sign}${String(hoursNum).padStart(2, '0')}:${String(minsNum).padStart(2, '0')}`;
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

	const startMs = Date.parse(startWeekend);
	const endMs = Date.parse(endDate);
	if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
		throw new Error('Invalid event timestamps.');
	}
	if (endMs < startMs) {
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
		.select('id, name, tier, season, start_weekend, end_date, image, complete')
		.order('season', { ascending: false })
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

const MAX_INPUT_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_EVENT_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_EVENT_IMAGE_FORMATS = new Set([
	'jpeg',
	'png',
	'webp',
	'gif',
	'tiff',
	'avif',
	'bmp',
	'svg',
]);

/**
 * Decodes any base64-encoded image upload and converts it to a resized WebP buffer via sharp.
 *
 * @param {string} imageBase64
 * @returns {Promise<Buffer>}
 */
async function convertImageToWebp(imageBase64) {
	const raw = String(imageBase64)
		.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '')
		.replace(/\s+/g, '');
	const buf = Buffer.from(raw, 'base64');
	if (buf.length === 0) {
		throw new Error('Uploaded image is empty.');
	}
	if (buf.length > MAX_INPUT_IMAGE_BYTES) {
		throw new Error('Image must be 10 MB or smaller.');
	}

	const metadata = await sharp(buf, { limitInputPixels: 40_000_000 }).metadata();
	if (!metadata.format || !ALLOWED_EVENT_IMAGE_FORMATS.has(metadata.format)) {
		throw new Error('Unsupported event image format.');
	}

	const converted = await sharp(buf, { limitInputPixels: 40_000_000 })
		.rotate()
		.resize(1600, 1600, { fit: 'inside', withoutEnlargement: true })
		.webp({ quality: 88 })
		.toBuffer();

	if (converted.length > MAX_EVENT_IMAGE_BYTES) {
		throw new Error('Converted WebP image must be 5 MB or smaller.');
	}
	if (
		converted.length < 12 ||
		converted.subarray(0, 4).toString('ascii') !== 'RIFF' ||
		converted.subarray(8, 12).toString('ascii') !== 'WEBP'
	) {
		throw new Error('Failed to produce a valid WebP image.');
	}
	return converted;
}

/**
 * Validates event fields, checks the distribution tier exists, converts any uploaded image to WebP,
 * renames it from the event name, and inserts a new event row.
 *
 * @param {import('@supabase/supabase-js').SupabaseClient} client
 * @param {{ name?: string, tier?: number | string, season?: number | string, startDate?: string, endDate?: string, utcOffset?: string, imageBase64?: string }} params
 * @returns {Promise<Record<string, unknown>>}
 */
export async function appendEvent(
	client,
	{ name, tier, season, startDate, endDate, utcOffset, imageBase64 },
) {
	const trimmedName = String(name ?? '').trim();
	if (!trimmedName) {
		throw new Error('Event name is required.');
	}

	const numericTier = Number(tier);
	if (!Number.isInteger(numericTier) || numericTier < 0) {
		throw new Error('Tier must be a non-negative integer.');
	}

	let numericSeason = season !== undefined && season !== '' ? Number(season) : NaN;
	if (
		season !== undefined &&
		season !== '' &&
		(!Number.isInteger(numericSeason) || numericSeason <= 0)
	) {
		throw new Error('Season must be a positive integer.');
	}
	if (!Number.isInteger(numericSeason) || numericSeason <= 0) {
		const { data: stateRow, error: stateErr } = await client
			.from('system_state')
			.select('season')
			.order('updated_at', { ascending: false })
			.limit(1)
			.maybeSingle();
		if (stateErr) throw new Error(stateErr.message);
		numericSeason = Number(stateRow?.season) || 14;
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

	const rawImage = typeof imageBase64 === 'string' ? imageBase64.trim() : '';
	const imageBuf = rawImage ? await convertImageToWebp(rawImage) : null;

	const safeSlug = trimmedName.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '') || 'event';
	const image = imageBuf ? `${safeSlug}.webp` : null;

	if (imageBuf && image) {
		const { error: uploadErr } = await client.storage.from('events').upload(image, imageBuf, {
			contentType: 'image/webp',
			upsert: true,
		});
		if (uploadErr) {
			throw new Error(`Image upload failed: ${uploadErr.message}`);
		}
	}

	const { data, error } = await client
		.from('events')
		.insert({
			name: trimmedName,
			tier: numericTier,
			season: numericSeason,
			start_weekend: startWeekend,
			end_date: parsedEndDate,
			image,
			complete: false,
		})
		.select('id, name, tier, season, start_weekend, end_date, image, complete')
		.single();

	if (error) throw new Error(error.message);
	return data;
}
