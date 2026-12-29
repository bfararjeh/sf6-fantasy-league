import { globalCache } from './ttlCache.js';

const DEFAULT_SEASON = 14;
const EVENTS_TTL_MS = 5 * 60 * 1000; // 5 minutes: tournament schedule & completion flags rarely change minute-to-minute

export class EventService {
	/**
	 * @param {import('./baseService.js').BaseService} base
	 */
	constructor(base) {
		this.base = base;
		this.supabase = base.supabase;
		this.userId = base.userId;
	}

	/**
	 * Resolves `season` override or falls back to the current active `system_state.season`.
	 *
	 * @param {number | null} [season]
	 * @returns {Promise<number>}
	 */
	async _resolveSeason(season = null) {
		const parsed = Number(season);
		if (Number.isInteger(parsed) && parsed > 0) {
			return parsed;
		}
		try {
			const state = await this.base.getSystemState();
			const parsedSys = Number(state?.season);
			if (Number.isInteger(parsedSys) && parsedSys > 0) {
				return parsedSys;
			}
		} catch {
			// ignore lookup failure and fall back
		}
		return DEFAULT_SEASON;
	}

	/**
	 * Returns all tournaments for a season sorted chronologically with proxy image URLs.
	 *
	 * @param {number | null} [season]
	 * @returns {Promise<import('../types.js').EventRow[]>}
	 */
	async getEvents(season = null) {
		const targetSeason = await this._resolveSeason(season);
		// Shared across all users, so cache each season's sorted/formatted events list for 5 minutes.
		return await globalCache.getOrFetch(`events:s${targetSeason}`, EVENTS_TTL_MS, async () => {
			/** @type {import('../types.js').EventRow[]} */
			const events = await this.base.verifyQuery(
				this.supabase.from('events').select('*').eq('season', targetSeason),
			);

			const formatted = (events || []).map((event) => {
				const imageName = event.image;
				const hasValidImage =
					typeof imageName === 'string' &&
					!imageName.includes('..') &&
					/^[a-zA-Z0-9._-]+\.webp$/i.test(imageName);
				const publicUrl = hasValidImage
					? this.supabase.storage?.from?.('events')?.getPublicUrl?.(imageName)?.data?.publicUrl
					: null;

				return {
					...event,
					image_url: publicUrl || '/images/event_placeholder.png',
				};
			});

			formatted.sort(
				(a, b) => new Date(a.start_weekend).getTime() - new Date(b.start_weekend).getTime(),
			);

			return formatted;
		});
	}

	/**
	 * Fetches player finishes and points for a completed tournament.
	 *
	 * @param {string | number} eventId
	 * @returns {Promise<{ player: string, rank: number, points: number }[]>}
	 */
	async getEventStandings(eventId) {
		/** @type {{ complete: boolean }[]} */
		const eventRows = await this.base.verifyQuery(
			this.supabase.from('events').select('complete').eq('id', eventId).limit(1),
		);
		const event = eventRows?.[0] || null;
		if (!event) {
			/** @type {import('../types.js').HttpError} */
			const err = new Error('Event not found.');
			err.status = 404;
			throw err;
		}
		if (!event.complete) {
			throw new Error('This tournament is not complete yet!');
		}

		/** @type {{ player: string, rank: number, points: number }[]} */
		const scoreHistory = await this.base.verifyQuery(
			this.supabase.from('score_history').select('player, rank, points').eq('event', eventId),
		);

		return scoreHistory || [];
	}

	/**
	 * Checks whether `leagueId` has finished drafting using cached/memoized memberships first.
	 *
	 * @param {string} leagueId
	 * @returns {Promise<boolean>}
	 */
	async _isLeagueDraftComplete(leagueId) {
		const myLeagues = await this.base.getMyLeagues();
		const known = myLeagues.find((l) => l.league_id === leagueId);
		if (known) {
			return known.draft_complete === true;
		}
		/** @type {{ draft_complete?: boolean }[]} */
		const leagueRows = await this.base.verifyQuery(
			this.supabase.from('leagues').select('draft_complete').eq('league_id', leagueId).limit(1),
		);
		return leagueRows?.[0]?.draft_complete === true;
	}

	/**
	 * Fetches points scored by a single user's roster at a completed tournament.
	 *
	 * @param {string | null} teamId
	 * @param {string | number} eventId
	 * @returns {Promise<{ player: string, points: number, rank: number | null }[] | null>}
	 */
	async getUserEventScores(teamId, eventId) {
		if (!teamId) {
			throw new Error("You don't have a team!");
		}

		const leagueId = await this.base.getMyLeague();
		if (leagueId && !(await this._isLeagueDraftComplete(leagueId))) {
			throw new Error("Your league's draft is not complete yet!");
		}

		/** @type {[ { start_weekend: string, complete: boolean }[], { player_name: string, joined_at: string, left_at: string | null }[] ]} */
		const [eventRows, players] = await Promise.all([
			this.base.verifyQuery(
				this.supabase.from('events').select('start_weekend, complete').eq('id', eventId).limit(1),
			),
			this.base.verifyQuery(
				this.supabase
					.from('team_players')
					.select('player_name, joined_at, left_at')
					.eq('team_id', teamId),
			),
		]);
		const event = eventRows?.[0] || null;
		if (!event) {
			/** @type {import('../types.js').HttpError} */
			const err = new Error('Event not found.');
			err.status = 404;
			throw err;
		}
		if (!event.complete) {
			throw new Error('This tournament is not complete yet!');
		}

		const startWeekend = new Date(event.start_weekend).getTime();
		const filteredPlayers = (players || []).filter((p) => {
			const joinedAt = new Date(p.joined_at).getTime();
			const leftAt = p.left_at ? new Date(p.left_at).getTime() : null;
			return joinedAt < startWeekend && (leftAt === null || leftAt >= startWeekend);
		});

		const playerNames = filteredPlayers.map((p) => p.player_name);
		if (playerNames.length === 0) {
			return null;
		}

		/** @type {{ player: string, points: number, rank: number }[]} */
		const scoreHistory = await this.base.verifyQuery(
			this.supabase
				.from('score_history')
				.select('player, points, rank')
				.eq('event', eventId)
				.in('player', playerNames),
		);

		const scoreLookup = Object.fromEntries(
			(scoreHistory || []).map((sh) => [sh.player, { points: sh.points, rank: sh.rank }]),
		);

		return filteredPlayers.map((p) => ({
			player: p.player_name,
			points: scoreLookup[p.player_name]?.points ?? 0,
			rank: scoreLookup[p.player_name]?.rank ?? null,
		}));
	}

	/**
	 * Fetches tournament scores grouped per leaguemate (keyed by `user_id` to prevent duplicate-name collisions).
	 *
	 * @param {string | null} leagueId
	 * @param {string | number} eventId
	 * @returns {Promise<import('../types.js').LeagueEventScoreEntry[] | null>}
	 */
	async getLeagueEventScores(leagueId, eventId) {
		if (!leagueId) {
			throw new Error('You are not part of a league!');
		}

		if (!(await this._isLeagueDraftComplete(leagueId))) {
			throw new Error("Your league's draft is not complete yet!");
		}

		const [eventRows, rawTeams] = await Promise.all([
			this.base.verifyQuery(
				this.supabase.from('events').select('start_weekend, complete').eq('id', eventId).limit(1),
			),
			this.base.verifyQuery(
				this.supabase
					.from('teams')
					.select(
						`
					team_id,
					owner:managers!teams_team_owner_fkey(
						manager_name,
						user_id
					)
				`,
					)
					.eq('league_id', leagueId),
			),
		]);
		const event = eventRows?.[0] || null;
		if (!event) {
			/** @type {import('../types.js').HttpError} */
			const err = new Error('Event not found.');
			err.status = 404;
			throw err;
		}
		if (!event.complete) {
			throw new Error('This tournament is not complete yet!');
		}

		const startWeekend = new Date(event.start_weekend).getTime();
		// Many-to-one PostgREST FK joins return a single object at runtime, not an array.
		const teams =
			/** @type {{ team_id: string, owner: { manager_name: string, user_id: string } | null }[]} */ (
				/** @type {unknown} */ (rawTeams)
			);

		if (!teams || teams.length === 0) {
			return null;
		}

		const leaguemateIds = teams.map((t) => t.team_id);

		/** @type {{ team_id: string, player_name: string, joined_at: string, left_at: string | null }[]} */
		const allPlayers = await this.base.verifyQuery(
			this.supabase
				.from('team_players')
				.select('team_id, player_name, joined_at, left_at')
				.in('team_id', leaguemateIds),
		);

		const activePlayers = (allPlayers || []).filter((p) => {
			const joinedAt = new Date(p.joined_at).getTime();
			const leftAt = p.left_at ? new Date(p.left_at).getTime() : null;
			return joinedAt < startWeekend && (leftAt === null || leftAt >= startWeekend);
		});

		if (activePlayers.length === 0) {
			return [];
		}

		const playerNames = [...new Set(activePlayers.map((p) => p.player_name))];
		/** @type {{ player: string, points: number, rank: number }[]} */
		const allScores = await this.base.verifyQuery(
			this.supabase
				.from('score_history')
				.select('player, points, rank')
				.eq('event', eventId)
				.in('player', playerNames),
		);

		const scoreLookup = Object.fromEntries(
			(allScores || []).map((sh) => [sh.player, { points: sh.points, rank: sh.rank }]),
		);

		/** @type {import('../types.js').LeagueEventScoreEntry[]} */
		const entries = [];
		for (const team of teams) {
			const teamPlayers = activePlayers.filter((p) => p.team_id === team.team_id);
			if (teamPlayers.length > 0 && team.owner?.user_id) {
				entries.push({
					user_id: team.owner.user_id,
					manager_name: team.owner.manager_name || 'Unknown',
					players: Object.fromEntries(
						teamPlayers.map((p) => [
							p.player_name,
							{
								points: scoreLookup[p.player_name]?.points ?? 0,
								rank: scoreLookup[p.player_name]?.rank ?? null,
							},
						]),
					),
				});
			}
		}

		return entries;
	}

	/**
	 * Builds a chronological cumulative-points timeline for a pro player within a season or tenure window.
	 *
	 * @param {string} player
	 * @param {string | null} [joinedAt]
	 * @param {string | null} [leftAt]
	 * @param {number | null} [season]
	 * @returns {Promise<{ event_id: string | number | null, event_name: string, event_date: string, points_gained: number, rank: number, points_after: number }[]>}
	 */
	async getPlayerPointsTimeline(player, joinedAt = null, leftAt = null, season = null) {
		const cleanPlayer = typeof player === 'string' ? player.trim() : '';
		if (!cleanPlayer) {
			throw new Error('Player name must be provided.');
		}
		if (joinedAt && Number.isNaN(new Date(joinedAt).getTime())) {
			throw new Error('Invalid joined_at timestamp.');
		}
		if (leftAt && Number.isNaN(new Date(leftAt).getTime())) {
			throw new Error('Invalid left_at timestamp.');
		}

		const [rawHistory, targetSeason] = await Promise.all([
			this.base.verifyQuery(
				this.supabase
					.from('score_history')
					.select(
						`
					events(id, name, start_weekend, season),
					rank,
					points
				`,
					)
					.eq('player', cleanPlayer),
			),
			this._resolveSeason(season),
		]);
		const scoreHistory =
			/** @type {{ events?: { id: string | number, name: string, start_weekend: string, season?: number | null } | null, rank: number, points: number }[]} */ (
				/** @type {unknown} */ (rawHistory)
			);

		const joinedMs = joinedAt ? new Date(joinedAt).getTime() : null;
		const leftMs = leftAt ? new Date(leftAt).getTime() : Number.MAX_SAFE_INTEGER;

		const history = (scoreHistory || [])
			.filter((sh) => {
				if (!sh.events?.start_weekend) return false;
				const eventSeason = Number(sh.events.season);
				if (Number.isInteger(eventSeason) && eventSeason > 0) {
					if (eventSeason !== targetSeason) return false;
				} else if (joinedMs === null) {
					return false;
				}
				const eventMs = new Date(sh.events.start_weekend).getTime();
				if (Number.isNaN(eventMs)) return false;
				if (joinedMs !== null) {
					return joinedMs < eventMs && eventMs <= leftMs;
				}
				return eventMs <= leftMs;
			})
			.sort(
				(a, b) =>
					new Date(a.events?.start_weekend || 0).getTime() -
					new Date(b.events?.start_weekend || 0).getTime(),
			);

		let running = 0;
		return history.map((h) => {
			const pts = Number(h.points || 0);
			running += pts;
			return {
				event_id: h.events?.id ?? null,
				event_name: h.events?.name || 'Unknown Event',
				event_date: h.events?.start_weekend || '',
				points_gained: pts,
				rank: h.rank,
				points_after: running,
			};
		});
	}
}
