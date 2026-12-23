/**
 * Performs a same-origin browser request against the SvelteKit API proxy (`/api/*`).
 *
 * @template {Record<string, any>} [T=Record<string, any>]
 * @param {string} path
 * @param {Object} [opts]
 * @param {string} [opts.method]
 * @param {unknown} [opts.body]
 * @param {boolean} [opts.isFormData]
 * @returns {Promise<T>}
 */
export async function apiRequest(
	path,
	{ method = 'GET', body = undefined, isFormData = false } = {},
) {
	/** @type {Record<string, string>} */
	const headers = {};
	if (body !== undefined && !isFormData) {
		headers['Content-Type'] = 'application/json';
	}

	const res = await fetch(path, {
		method,
		headers,
		body:
			body === undefined
				? undefined
				: isFormData
					? /** @type {BodyInit} */ (body)
					: JSON.stringify(body),
	});

	const data = /** @type {T & { error?: string }} */ (await res.json().catch(() => ({})));
	if (!res.ok) {
		throw new Error(data.error || `Request failed (${res.status})`);
	}
	return data;
}
