/**
 * Preserves explicit HTTP error statuses (such as 401, 413, 503) and maps PostgREST JWT expiry errors to 401.
 *
 * @param {unknown} err
 * @param {number} [defaultStatus]
 * @returns {import('../types.js').HttpError}
 */
export function toClientError(err, defaultStatus = 400) {
	/** @type {import('../types.js').HttpError & { code?: string }} */
	const out = err instanceof Error ? err : new Error(String(err));
	if (
		out.code === 'PGRST301' ||
		/jwt expired/i.test(out.message) ||
		out.message === 'Unauthorized'
	) {
		out.status = 401;
		return out;
	}
	out.status = out.status || defaultStatus;
	return out;
}
