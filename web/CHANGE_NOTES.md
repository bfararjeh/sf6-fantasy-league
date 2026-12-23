# SF6 Fantasy League — Post-Change Architecture, Security & Audit Notes

This document consolidates **everything built, fixed, and hardened** across the web rewrite (`web-app`), functional bug-fix pass, Supabase security audit, and `systems-audit` pass so you can review all completed changes in one place.

Related docs:
- **[TODO_NOTES.md](./TODO_NOTES.md)** — open UI overhaul items, pre-launch polish, and upcoming features
- **[REPO_REVIEW_ORDER.md](./REPO_REVIEW_ORDER.md)** — ordered 7-part walkthrough checklist of the codebase
- **[HOSTING_NOTES.md](./HOSTING_NOTES.md)** — local Windows/macOS dev setup + Railway/Namecheap hosting

---

## 1. New Web Infrastructure (Replaced Legacy PyQt6 Client)

Because browsers cannot talk safely to a stateful desktop singleton or store tokens on disk (`AppData`), a two-tier web architecture was built inside `web/`:

- **Express API Server (`web/backend/`)**:
  - `server.js` — Express app entry point, comma-separated `FRONTEND_ORIGIN` CORS support, `/api/health`, route mounting, and JSON error handler (`{ error }`).
  - `db/supabaseClient.js` — Per-request Supabase JS v2 clients (`persistSession: false`, `autoRefreshToken: false`) with optional `Authorization: Bearer <token>` so concurrent users stay strictly isolated under RLS.
  - `middleware/auth.js` — Bearer JWT verification with a 60s token cache (`evictAuthToken` on logout) and per-request `BaseService` injection.
  - `services/ttlCache.js` — Shared in-memory TTL cache for public read-only tables (`players`, `events`, `trade_windows`, `global_stats`, `system_state`).
  - `services/imageCacheService.js` + `routes/images.js` — 24h TTL + ETag Storage image cache and same-origin image proxy (`/api/images/avatars/:userId`, `/api/images/events/:filename`), returning `404` on missing assets so standalone backend deploys don't rely on frontend static paths.
  - Routes (`routes/*.js`) & Services (`services/*.js`) — Bundled endpoints (`GET /api/league`, `GET /api/trades`) with request-scoped `getMyLeague()` / `getMyTeam()` memoization and league-scoped team lookups.
- **SvelteKit SSR Bridge & `httpOnly` Cookie Auth (`web/frontend/`)**:
  - `src/lib/server/api.js` & `src/lib/server/session.js` — `httpOnly`, `sameSite: 'lax'` cookie management with local JWT `exp` fast-path and transparent refresh.
  - `src/hooks.server.js` — SSR auth guard & `/login` / `/signup` <-> `/home` redirects.
  - `src/routes/api/[...path]/+server.js` — Same-origin `/api/*` proxy enforcing route-prefix allowlisting, path-traversal checks, `Origin` CSRF validation on `POST`/`DELETE`, safe JSON error handling (`400`), automatic `401` token refresh (including `auth/avatar` and `auth/me`) via `x-refreshed-access-token`, and binary image streaming.
- **Reactive Client State, Realtime & Audio (`web/frontend/src/lib/controllers/`)**:
  - `session.svelte.js` — Svelte 5 `$state` store replacing Python's static `Session` class (now tracks dynamic `season` from `system_state`).
  - `apiClient.js` — Browser `fetch` wrapper that syncs refreshed access tokens into `sessionStore` and cleanly clears state + redirects to `/login` on terminal `401`.
  - `realtimeListener.js` — Env-configured Phoenix WebSocket client (`PUBLIC_SUPABASE_URL` / `PUBLIC_SUPABASE_ANON_KEY`) with 30s heartbeat and exponential backoff (up to 10 attempts, max 30s).
  - `soundManager.js` — First-interaction browser autoplay unlock for BGM and cloned SFX playback.
- **Local-Only Admin Tool (`web/admin/`, never deployed)**:
  - Runs strictly on `127.0.0.1:3002` with `Host` and `Origin` guards using `SUPABASE_SECRET_KEY`.
  - Features 1-for-1 Levenshtein fuzzy score matcher (`lib/fuzzyMatcher.js`), atomic `submit_event_scores()` score publishing + optional live banner, Events Manager, Players & Capcom Cup Qualified manager, Trade Windows manager, and System Banner / Season / DB Maintenance triggers (`master_update()`, `compute_global_stats()`).

---

## 2. Supabase Schema & Security Audit (Phases 1–4 Complete)

All changes were applied cleanly via Supabase migrations (`phase1a`–`phase1c`, `phase2`, `phase3`, `phase4a`–`phase4c`):

### Schema Map (15 Tables)
| Table | Access Pattern | Key Constraints / Notes |
| --- | --- | --- |
| `managers` | Read same league; inserted atomically by auth trigger | `user_id` PK -> `auth.users(id)` `ON DELETE CASCADE` |
| `leagues` | Read same league; mutated only via `SECURITY DEFINER` RPCs | Holds `league_owner`, `forfeit`, `locked`, `draft_order`, `pick_turn`, `pick_direction`, `draft_complete` |
| `teams` | Read same league; created via `create_team()` RPC | `UNIQUE (league_id, team_owner)` |
| `team_players` | Read same league; mutated only by `pick_player`, trade RPCs, `reset_draft`, `master_update` | Partial `UNIQUE (league_id, player_name) WHERE left_at IS NULL` (`team_players_league_player_active`) |
| `players` | `authenticated` read-only (`SELECT`) | Pool roster, `region`, `cum_points`, `qualified` |
| `events` | `authenticated` read-only (`SELECT`) | Season tournament schedule, `tier`, `start_weekend`, `end_date`, `complete` |
| `score_history` | `authenticated` read-only (`SELECT`) | `UNIQUE (event, player)` (`score_history_event_player_uidx`) |
| `distributions`, `global_stats`, `system_state`, `trade_windows`, `regions` | `authenticated` read-only (`SELECT`) | Admin-managed public/reference tables (`service_role` writes via `web/admin`) |
| `league_history` | Read same league | Written strictly by Postgres triggers/RPCs |
| `league_chat` | Read & insert own league | RLS checks `sender = private.my_manager_name()` and `char_length(message) BETWEEN 1 AND 128` |
| `trade_requests` | Read own (`initiator_id` or `receiver_id`); insert via RPC; delete own | `initiator_id` / `receiver_id` scoped |
| `trades` | Read own league; inserted only by trade RPCs | Immutable completed trade ledger |

### Hardening & Postgres Functions
- **RLS & Helpers**: Unexposed `private.my_league_id()` and `private.my_manager_name()` helpers; direct client writes locked off `managers`, `leagues`, `teams`, `team_players`, and `trade_requests` (`INSERT`); `realtime.messages` locked to caller's `league:<my_league_id>:chat|history`; `avatars` storage bucket writes locked to `name = auth.uid() || '.webp'`; covering indexes added on all 12 FK columns.
- **Trade Bug & Security Fixes**: Fixed `AND completed_at IS NULL` bug in `accept_trade_request` and `execute_pool_trade`; added `auth.uid()` checks, `draft_complete` enforcement, active `trade_windows` checks, consistent `LEAST`/`GREATEST` advisory lock ordering, and `10`-request open outgoing cap in `create_player_request`.
- **Atomic Game & Auth RPCs (`SECURITY DEFINER`, pinned `search_path`)**:
  - `create_league`, `join_league`, `leave_league`, `assign_draft_order` (UUID bijection + reset `draft_order` on join/leave without logging spurious `null` history messages), `begin_draft`, `reset_draft` (owner-only escape hatch while `locked AND NOT draft_complete`), `set_forfeit` (blocked when locked), `create_team`, `pick_player` (inserts `team_players` before advancing turn/completing draft), `create_player_request`, and `on_auth_user_created` (`handle_new_auth_user` trigger).
- **`service_role`-Only Aggregate & Admin RPCs (`REVOKE`d from `PUBLIC`/`anon`/`authenticated`)**:
  - `update_cum_points()` — deterministic latest `system_state` (`ORDER BY updated_at DESC LIMIT 1`) and March 1 season cutoff matching `EventService`.
  - `compute_global_stats()` — counts **active rosters only** (`left_at IS NULL`) with deterministic tiebreakers.
  - `submit_event_scores(p_event_id, p_rows)` — atomic score insert + `master_update()` + `events.complete = true`.

---

## 3. Functional Bug Fixes & Systems Audit Improvements

- **Draft & League**: Fixed stale `draft_order` deadlock, partial `pickPlayer()` write ordering, hidden already-drafted players in the picker (`cum_points` + `region` preview), enforced `locked` forfeit lock, added owner `Reset Draft` recovery, relaxed league/team/forfeit/username character rules + trimmed inputs, and bounded `league_history` / `league_chat` queries to the latest `200` rows with relaxed chat punctuation.
- **Trading**: Blocked mid-draft trades across backend/DB/UI, scoped `trade_requests` to the active window, blocked self-trades and duplicate/spam requests, allowed cancelling/rejecting requests at `0` trades left, fixed pre-draft copy & `"00:00 UTC"` timestamps, made `rejectRequest` / `deleteRequest` error cleanly if missing, reused cached `getTradeWindows()`, and added `cum_points`/`points` + mobile labels across `U2P`, `U2U`, and Trade History.
- **Leaderboards, Events & Stats**: Aligned `total_points` to include former players, included 0-pick teams, keyed former accordions by `user_id`, added `(+X former pts)` to `ExportLeagueModal` HTML + PNG, fixed `PlayerStatCard` average calculation, keyed `statTimelineCache` by tenure (`id|joined_at|left_at`), removed `< 64` silent rank-32 truncation in `EventService.getEventStandings()`, aligned tenure boundary comparisons with `update_team_points()`, applied tie-aware `applyRanks()` on Event League tab, added `"Awaiting Scores"` badge, and removed the 48-player cutoff on `/qualified`.
- **Platform & Auth Reliability**: Fixed `.table()` -> `.from()`, lowercase flag URLs, `world.svg` normalization, same-origin avatar proxy, JS XSS escaping, auto-centered `sharp` avatar cropping (`<= 512x512` WebP `<= 200KB`), dynamic `season` from `system_state`, removed the obsolete desktop-EXE `blocking`/`min_version` kill-switch, fixed `HeaderBar` SSR `Math.random()` hydration mismatch, scoped `BlueScreen` away from extension/ResizeObserver noise, and added `POST /api/auth/forgot-password` on `/login`.

---

## 4. Mobile Layout & Automated Tests

- **Mobile Support (`web/frontend/src/`)**: Added responsive layouts from `375px` up across chrome, modals, charts, carousels, `/league`, `/events`, and `/trades` without altering `>= 1024px` (`1200x800`) desktop framing.
- **Unit Test Suites**:
  - `web/backend/tests/services.test.js` — validation rules, `resetDraft`, snake draft delegation, self-trade guards, `rejectRequest`/`deleteRequest`, `getLeaguePlayerOwners`, `getLeaguemateStandings`, `getFullTeamInfo`, `getEventStandings`, `getUserEventScores` tenure bounds, dynamic season timeline, `TtlCache`, request memoization (`getMyLeague` / `getMyTeam`), `assignAvatar` crop/compression, Express `/api/health` + `401` guard.
  - `web/admin/tests/fuzzyMatcher.test.js` — sponsor stripping, placement parsing, tier cutoff scoring, fuzzy matching, UTC offset timestamps, `adminToolsHandler` validation, `submitScores` RPC delegation, and localhost `Host`/`Origin` guards.
