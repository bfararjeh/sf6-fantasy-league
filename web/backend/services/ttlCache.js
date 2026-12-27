/**
 * A very simple in-memory cache where each saved item expires after a set time (TTL = Time To Live).
 *
 * Think of it like a sticky note with an expiration clock:
 * - While the clock hasn't run out, we hand back the saved value in 0ms instead of asking Supabase again.
 * - Once the clock runs out, we throw the sticky note away and fetch fresh data once.
 *
 * IMPORTANT RULE FOR JUNIOR DEVS:
 * Only put SHARED, READ-ONLY data in `globalCache` (like the list of pro players or tournaments).
 * NEVER put user-specific data (like someone's team, league, or trade requests) in `globalCache`,
 * otherwise User A could accidentally see User B's data!
 */
export class TtlCache {
	constructor() {
		/**
		 * Plain Map storing: key -> { value, expiresAt }
		 * @type {Map<string, { value: unknown, expiresAt: number }>}
		 */
		this._store = new Map();
		/**
		 * Tracks active fetch promises per key to prevent cache-miss thundering herds.
		 * @type {Map<string, Promise<unknown>>}
		 */
		this._inFlight = new Map();
	}

	/**
	 * Read a value if it exists and hasn't expired yet. Returns `null` on a miss.
	 *
	 * @template T
	 * @param {string} key
	 * @returns {T | null}
	 */
	get(key) {
		const entry = this._store.get(key);
		if (!entry) {
			return null;
		}

		// If the expiration timestamp has passed, clean up the stale entry and treat it as a miss.
		if (Date.now() >= entry.expiresAt) {
			this._store.delete(key);
			return null;
		}

		return /** @type {T} */ (entry.value);
	}

	/**
	 * Save a value for `ttlMs` milliseconds (for example, 5 * 60 * 1000 = 5 minutes).
	 *
	 * @template T
	 * @param {string} key
	 * @param {T} value
	 * @param {number} ttlMs
	 */
	set(key, value, ttlMs) {
		const now = Date.now();
		if (this._store.size >= 200) {
			for (const [k, entry] of this._store) {
				if (now >= entry.expiresAt) {
					this._store.delete(k);
				}
			}
		}
		this._store.set(key, {
			value,
			expiresAt: now + ttlMs,
		});
	}

	/**
	 * Convenience helper: return the cached value if fresh, otherwise run `fetchFn()` once
	 * (deduplicating concurrent misses), save what it returns, and hand it back.
	 *
	 * @template T
	 * @param {string} key
	 * @param {number} ttlMs
	 * @param {() => Promise<T>} fetchFn
	 * @returns {Promise<T>}
	 */
	async getOrFetch(key, ttlMs, fetchFn) {
		const entry = this._store.get(key);
		if (entry) {
			if (Date.now() < entry.expiresAt) {
				return /** @type {T} */ (entry.value);
			}
			this._store.delete(key);
		}

		const existing = this._inFlight.get(key);
		if (existing) {
			return /** @type {T} */ (await existing);
		}

		let fetchPromise;
		try {
			fetchPromise = Promise.resolve(fetchFn());
		} catch (err) {
			return Promise.reject(err);
		}

		const pending = fetchPromise
			.then((freshValue) => {
				// Only write back if this fetch wasn't invalidated via delete() while in-flight.
				if (this._inFlight.get(key) === pending) {
					this.set(key, freshValue, ttlMs);
				}
				return freshValue;
			})
			.finally(() => {
				if (this._inFlight.get(key) === pending) {
					this._inFlight.delete(key);
				}
			});

		this._inFlight.set(key, pending);
		return await pending;
	}

	/**
	 * @param {string} key
	 */
	delete(key) {
		this._store.delete(key);
		this._inFlight.delete(key);
	}
}

// Single shared cache for read-only public tables across requests.
export const globalCache = new TtlCache();
