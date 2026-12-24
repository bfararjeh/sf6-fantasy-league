/**
 * Shared JSDoc typedefs for the Express backend.
 * Keeping type definitions in one file lets services and routes stay pure JavaScript with full editor/tsc checking.
 */

/**
 * @typedef {import('@supabase/supabase-js').SupabaseClient} SupabaseClient
 * @typedef {import('./services/baseService.js').BaseService} BaseService
 */

/**
 * @typedef {Object} AuthSession
 * @property {string} user_id
 * @property {string} username
 * @property {string} access_token
 * @property {string} refresh_token
 */

/**
 * @typedef {Object} LeagueMember
 * @property {string} user_id
 * @property {string} manager_name
 */

/**
 * @typedef {Object} LeagueInfo
 * @property {string} league_id
 * @property {string} league_name
 * @property {string | null} forfeit
 * @property {string} league_owner
 * @property {LeagueMember[]} leaguemates
 * @property {boolean} locked
 * @property {(string | undefined)[]} [draft_order]
 * @property {string} [next_pick]
 * @property {string} [next_pick_user_id]
 * @property {number} [pick_direction]
 * @property {boolean} [draft_complete]
 */

/**
 * @typedef {Object} TeamPlayerSummary
 * @property {string} id
 * @property {number | null} points
 * @property {string} region
 * @property {string} joined_at
 * @property {string | null} left_at
 */

/**
 * @typedef {Object} TeamInfo
 * @property {string} team_name
 * @property {string} team_id
 * @property {TeamPlayerSummary[]} players
 * @property {TeamPlayerSummary[]} inactive_players
 * @property {number} total_points
 */

/**
 * @typedef {Object} StandingPlayer
 * @property {string} player_name
 * @property {number | null} points
 * @property {string} joined_at
 * @property {string | null} [left_at]
 */

/**
 * @typedef {Object} StandingEntry
 * @property {string | null | undefined} league_name
 * @property {string} team_name
 * @property {string | null | undefined} user_name
 * @property {string | null | undefined} user_id
 * @property {StandingPlayer[]} players
 * @property {StandingPlayer[]} former_players
 * @property {number} total_points
 */

/**
 * @typedef {Object} PlayerRow
 * @property {string} name
 * @property {string} region
 * @property {number} cum_points
 * @property {boolean} qualified
 */

/**
 * @typedef {Object} EventRow
 * @property {number} id
 * @property {string} name
 * @property {number} tier
 * @property {string} start_weekend
 * @property {string} end_date
 * @property {string | null} image
 * @property {boolean} complete
 * @property {string} [image_url]
 */

/**
 * @typedef {Object} TradeWindow
 * @property {number} id
 * @property {string} start_date
 * @property {string} end_date
 */

/**
 * @typedef {Object} TradeRequest
 * @property {number | string} request_id
 * @property {string} initiator_id
 * @property {string} receiver_id
 * @property {string} league_id
 * @property {string} initiator_player
 * @property {string} receiver_player
 * @property {number} trade_window_id
 * @property {string} created_at
 */

/**
 * @typedef {Object} LeagueEventScoreEntry
 * @property {string} user_id
 * @property {string} manager_name
 * @property {Record<string, { points: number, rank: number | null }>} players
 */

/**
 * @typedef {Object} CachedImageResult
 * @property {Buffer} buffer
 * @property {string} [etag]
 * @property {string} contentType
 */

/**
 * @typedef {Error & { status?: number }} HttpError
 */

/**
 * @typedef {import('express').Request & { baseService?: BaseService, file?: { buffer: Buffer } }} AuthedRequest
 */

export {};
