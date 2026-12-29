/**
 * Shared JSDoc typedefs for the SvelteKit frontend.
 */

/**
 * @typedef {Object} Session
 * @property {string} user_id
 * @property {string} username
 * @property {string} access_token
 * @property {string} [refresh_token]
 */

/**
 * @typedef {Object} SystemState
 * @property {string | null} banner_message
 * @property {number} [season]
 * @property {'active' | 'post_season'} [phase]
 * @property {string | null} [season_end_at]
 * @property {string | null} [next_season_at]
 * @property {number[]} [available_seasons]
 * @property {string | null} updated_at
 */

/**
 * @typedef {Object} LeagueMember
 * @property {string} user_id
 * @property {string} manager_name
 */

/**
 * @typedef {Object} LeagueSummary
 * @property {string} league_id
 * @property {string} league_name
 * @property {string} league_owner
 * @property {boolean} locked
 * @property {boolean} draft_complete
 * @property {string} joined_at
 * @property {string | null} [pick_turn]
 */

/**
 * @typedef {Object} LeagueOverviewEntry
 * @property {string} league_id
 * @property {string} league_name
 * @property {string} league_owner
 * @property {boolean} locked
 * @property {boolean} draft_complete
 * @property {string} joined_at
 * @property {number} member_count
 * @property {number} team_count
 * @property {string | null} team_id
 * @property {string | null} team_name
 * @property {StandingPlayer[]} players
 * @property {number} total_points
 * @property {number | null} rank
 * @property {string | null} [pick_turn]
 */

/**
 * @typedef {Object} HomeNotification
 * @property {string} id
 * @property {'draft_turn' | 'trade_request' | 'draft_ready'} kind
 * @property {string} title
 * @property {string} detail
 * @property {string} href
 */

/**
 * @typedef {Object} LastEventSummary
 * @property {EventRow} event
 * @property {{ player: string, rank: number, points: number }[]} standings
 */

/**
 * @typedef {Object} HomeBundlePayload
 * @property {LeagueOverviewEntry[]} leagues
 * @property {string | null} active_league_id
 * @property {'live' | 'upcoming' | 'season_over'} event_status
 * @property {EventRow | null} next_event
 * @property {LastEventSummary | null} last_event
 * @property {'active' | 'upcoming' | 'none'} trade_window_status
 * @property {TradeWindow | null} active_trade_window
 * @property {TradeWindow | null} next_trade_window
 * @property {GlobalLeaderboardPayload} top_worldwide
 * @property {HomeNotification[]} notifications
 */

/**
 * @typedef {Object} DraftBoardEntry
 * @property {string} user_id
 * @property {string} manager_name
 * @property {string | null} team_name
 * @property {{ player_name: string, joined_at: string }[]} picks
 */

/**
 * @typedef {Object} LeagueInfo
 * @property {string} league_id
 * @property {string} league_name
 * @property {string | null} forfeit
 * @property {string} league_owner
 * @property {LeagueMember[]} leaguemates
 * @property {boolean} locked
 * @property {string[]} [draft_order]
 * @property {string[]} [draft_order_user_ids]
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
 * @property {string | null} [league_name]
 * @property {string} team_name
 * @property {string} user_name
 * @property {string} user_id
 * @property {StandingPlayer[]} players
 * @property {StandingPlayer[]} former_players
 * @property {number} total_points
 * @property {number} [rank]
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
 * @property {number | string} id
 * @property {string} name
 * @property {number} tier
 * @property {number} [season]
 * @property {string} start_weekend
 * @property {string} end_date
 * @property {string | null} image
 * @property {boolean} complete
 * @property {string} image_url
 */

/**
 * @typedef {Object} EventStandingRow
 * @property {string} player
 * @property {number} rank
 * @property {number} points
 */

/**
 * @typedef {Object} UserEventScoreRow
 * @property {string} player
 * @property {number} points
 * @property {number | null} rank
 */

/**
 * @typedef {Object} TimelineEntry
 * @property {number | string | null} [event_id]
 * @property {string} event_name
 * @property {string} event_date
 * @property {number} points_gained
 * @property {number} rank
 * @property {number} points_after
 */

/**
 * @typedef {Object} LeagueEventScoreEntry
 * @property {string} user_id
 * @property {string} manager_name
 * @property {Record<string, { points: number, rank: number | null }>} players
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
 * @property {string | null} [note]
 */

/**
 * @typedef {Object} TradeRow
 * @property {number | string} trade_id
 * @property {string} initiator_id
 * @property {string | null} receiver_id
 * @property {string} initiator_player
 * @property {string} receiver_player
 * @property {number} trade_window_id
 * @property {string} completed_at
 * @property {string | null} [note]
 */

/**
 * @typedef {Object} HallOfFameEntry
 * @property {string} id
 * @property {number} season
 * @property {string | null} user_id
 * @property {string} username
 * @property {string} teamname
 * @property {string | null} league_name
 * @property {number} total_points
 * @property {{ player_name: string, points: number, active: boolean }[]} roster_snapshot
 * @property {string} archived_at
 */

/**
 * @typedef {Object} GlobalLeaderboardTeam
 * @property {number} rank
 * @property {string} team_id
 * @property {string} [league_id]
 * @property {string | null} league_name
 * @property {string} user_id
 * @property {string} username
 * @property {string} teamname
 * @property {number} total_points
 */

/**
 * @typedef {Object} MyGlobalRankEntry
 * @property {number} rank
 * @property {number} total_teams
 * @property {string} team_id
 * @property {string} [league_id]
 * @property {string | null} league_name
 * @property {string} teamname
 * @property {number} total_points
 */

/**
 * @typedef {Object} GlobalLeaderboardPayload
 * @property {number} total_teams
 * @property {GlobalLeaderboardTeam[]} top_teams
 * @property {MyGlobalRankEntry[]} my_ranks
 */

/**
 * @typedef {Object} GlobalRegionStat
 * @property {string} region
 * @property {number} total_points
 */

/**
 * @typedef {Object} PickedPlayerStat
 * @property {string} player_name
 * @property {number} pick_count
 */

/**
 * @typedef {Object} BestScoringTeam
 * @property {string} user_id
 * @property {string} username
 * @property {string} teamname
 * @property {number} total_points
 */

/**
 * @typedef {Object} GlobalStats
 * @property {number} managers_count
 * @property {number} leagues_count
 * @property {number} trades_count
 * @property {number} unique_players_picked
 * @property {BestScoringTeam | null} [best_scoring_team]
 * @property {GlobalRegionStat[]} [players_by_region]
 * @property {PickedPlayerStat[]} [most_picked_players]
 * @property {PickedPlayerStat[]} [least_picked_players]
 */

/**
 * @typedef {Object} FeedEntry
 * @property {string} created_at
 * @property {string} [message]
 * @property {string} [sender]
 */

/**
 * @typedef {Object} LeagueAnalyticsPayload
 * @property {string} league_id
 * @property {{ events: { id: number | string, name: string, start_weekend: string, tier: number }[], teams: { user_id: string, manager_name: string, team_name: string, series: number[] }[] }} league_race
 * @property {{ event_id: number | string, event_name: string, start_weekend: string, tier: number, mvp_user_id: string | null, mvp_manager_name: string | null, mvp_user_ids: string[], mvp_manager_names: string[], points: number }[]} event_mvps
 * @property {{ user_id: string, manager_name: string, team_name: string, mvp_player: string | null, mvp_points: number, total_points: number }[]} team_mvps
 * @property {{ trade_id: string, completed_at: string, initiator_id: string, initiator_name: string, initiator_player: string, receiver_id: string | null, receiver_name: string, receiver_player: string | null, note: string | null }[]} trade_value
 */

export {};
