import { globalCache } from './ttlCache.js';

export const SEASON = 13;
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
	 * Returns all tournaments sorted chronologically with proxy image URLs.
	 *
	 * @returns {Promise<import('../types.js').EventRow[]>}
	 */
	async getEvents() {
		// Shared across all users, so cache the sorted/formatted events list for 5 minutes.
		return await globalCache.getOrFetch('events', EVENTS_TTL_MS, async () => {
			/** @type {import('../types.js').EventRow[]} */
			const events = await this.base.verifyQuery(this.supabase.from('events').select('*'));

			const formatted = (events || []).map((event) => {
				const imageName = event.image;
				const hasValidImage = typeof imageName === 'string' && imageName.endsWith('.webp');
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
		/** @type {{ complete: boolean } | null} */
		const event = await this.base.verifyQuery(
			this.supabase.from('events').select('complete').eq('id', eventId).single(),
		);

		if (!event?.complete) {
			throw new Error('This tournament is not complete yet!');
		}

		/** @type {{ player: string, rank: number, points: number }[]} */
		const scoreHistory = await this.base.verifyQuery(
			this.supabase.from('score_history').select('player, rank, points').eq('event', eventId),
		);

		return scoreHistory || [];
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
		if (leagueId) {
			/** @type {{ draft_complete?: boolean } | null} */
			const league = await this.base.verifyQuery(
				this.supabase.from('leagues').select('draft_complete').eq('league_id', leagueId).single(),
			);
			if (league?.draft_complete !== true) {
				throw new Error("Your league's draft is not complete yet!");
			}
		}

		/** @type {{ start_weekend: string, complete: boolean } | null} */
		const event = await this.base.verifyQuery(
			this.supabase.from('events').select('start_weekend, complete').eq('id', eventId).single(),
		);

		if (!event?.complete) {
			throw new Error('This tournament is not complete yet!');
		}

		/** @type {{ player_name: string, joined_at: string, left_at: string | null }[]} */
		const players = await this.base.verifyQuery(
			this.supabase
				.from('team_players')
				.select('player_name, joined_at, left_at')
				.eq('team_id', teamId),
		);

		const startWeekend = new Date(event.start_weekend).getTime();
		const filteredPlayers = players.filter((p) => {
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
				.select('*')
				.eq('event', eventId)
				.in('player', playerNames),
		);

		const scoreLookup = Object.fromEntries(
			scoreHistory.map((sh) => [sh.player, { points: sh.points, rank: sh.rank }]),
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

		/** @type {{ draft_complete?: boolean } | null} */
		const league = await this.base.verifyQuery(
			this.supabase.from('leagues').select('draft_complete').eq('league_id', leagueId).single(),
		);

		if (league?.draft_complete !== true) {
			throw new Error("Your league's draft is not complete yet!");
		}

		/** @type {{ start_weekend: string, complete: boolean } | null} */
		const event = await this.base.verifyQuery(
			this.supabase.from('events').select('start_weekend, complete').eq('id', eventId).single(),
		);

		if (!event?.complete) {
			throw new Error('This tournament is not complete yet!');
		}

		const startWeekend = new Date(event.start_weekend).getTime();

		const rawTeams = await this.base.verifyQuery(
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
		);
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

		const activePlayers = allPlayers.filter((p) => {
			const joinedAt = new Date(p.joined_at).getTime();
			const leftAt = p.left_at ? new Date(p.left_at).getTime() : null;
			return joinedAt < startWeekend && (leftAt === null || leftAt >= startWeekend);
		});

		if (activePlayers.length === 0) {
			return [];
		}

		const playerNames = activePlayers.map((p) => p.player_name);
		/** @type {{ player: string, points: number, rank: number }[]} */
		const allScores = await this.base.verifyQuery(
			this.supabase
				.from('score_history')
				.select('*')
				.eq('event', eventId)
				.in('player', playerNames),
		);

		const scoreLookup = Object.fromEntries(
			allScores.map((sh) => [sh.player, { points: sh.points, rank: sh.rank }]),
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
	 * Builds a chronological cumulative-points timeline for a pro player within a tenure window.
	 *
	 * @param {string} player
	 * @param {string | null} [joinedAt]
	 * @param {string | null} [leftAt]
	 * @returns {Promise<{ event_name: string, event_date: string, points_gained: number, rank: number, points_after: number }[]>}
	 */
	async getPlayerPointsTimeline(player, joinedAt = null, leftAt = null) {
		const rawHistory = await this.base.verifyQuery(
			this.supabase
				.from('score_history')
				.select(
					`
					events(name, start_weekend),
					rank,
					points
				`,
				)
				.eq('player', player),
		);
		const scoreHistory =
			/** @type {{ events?: { name: string, start_weekend: string } | null, rank: number, points: number }[]} */ (
				/** @type {unknown} */ (rawHistory)
			);

		let season = SEASON;
		if (!joinedAt) {
			try {
				const state = await this.base.getSystemState();
				if (typeof state?.season === 'number') {
					season = state.season;
				}
			} catch {
				season = SEASON;
			}
		}

		const defaultJoined = Date.UTC(2013 + season, 2, 1); // March 1 UTC
		const joinedMs = joinedAt ? new Date(joinedAt).getTime() : defaultJoined;
		const leftMs = leftAt ? new Date(leftAt).getTime() : Number.MAX_SAFE_INTEGER;

		const history = (scoreHistory || [])
			.filter((sh) => {
				if (!sh.events?.start_weekend) return false;
				const eventMs = new Date(sh.events.start_weekend).getTime();
				const startsInWindow = joinedAt ? joinedMs < eventMs : defaultJoined <= eventMs;
				return startsInWindow && eventMs <= leftMs;
			})
			.sort(
				(a, b) =>
					new Date(a.events?.start_weekend || 0).getTime() -
					new Date(b.events?.start_weekend || 0).getTime(),
			);

		let running = 0;
		return history.map((h) => {
			running += h.points;
			return {
				event_name: h.events?.name || 'Unknown Event',
				event_date: h.events?.start_weekend || '',
				points_gained: h.points,
				rank: h.rank,
				points_after: running,
			};
		});
	}
}
