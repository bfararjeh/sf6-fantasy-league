// @ts-nocheck
export async function apiRequest(path, { method = "GET", body = undefined, isFormData = false } = {}) {
	const headers = {};
	if (body !== undefined && !isFormData) {
		headers["Content-Type"] = "application/json";
	}

	const res = await fetch(path, {
		method,
		headers,
		body:
			body === undefined
				? undefined
				: isFormData
					? body
					: JSON.stringify(body),
	});

	const data = await res.json().catch(() => ({}));
	if (!res.ok) {
		throw new Error(data.error || `Request failed (${res.status})`);
	}
	return data;
}
