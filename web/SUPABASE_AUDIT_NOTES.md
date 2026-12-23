# Supabase, Schema & Remaining Production Audit Notes

> [!NOTE]
> **Live Audit Applied (Phase 1 & Phase 2 Complete):** Migrations `phase1a_private_helpers_and_functions`, `phase1b_public_rls_and_indexes`, `phase1c_realtime_and_storage_rls`, and `phase2_atomic_game_rpcs_and_write_lockdown` have been applied to `idnmrntzyljrppeocbpa.supabase.co`.
>
> **What was fixed in Postgres + Backend:**
> - Fixed the `completed_at IS NULL` bug in `accept_trade_request` and `execute_pool_trade` (the 2-trade-per-window limit and pending-request cleanup were previously always counting `0`), added `auth.uid()` verification, active trade-window validation, `draft_complete` enforcement, and deadlock-safe advisory lock ordering.
> - Created atomic `SECURITY DEFINER` RPCs (`create_league`, `join_league`, `leave_league`, `assign_draft_order`, `begin_draft`, `set_forfeit`, `create_team`, `pick_player`, `create_player_request`) and updated `leagueService.js`, `teamService.js`, and `tradeService.js` to call them.
> - Locked `EXECUTE` permissions off `PUBLIC`/`anon` (and off `authenticated` for internal/admin functions), pinned `search_path` on all public functions, locked `realtime.messages` and `storage.objects` (`avatars`) to the owning user/league, locked down direct table writes, and added `UNIQUE (league_id, team_owner)` + covering FK indexes.
>
> **Remaining 2 Manual Follow-Ups:**
> 1. **Enable Leaked Password Protection** in **Supabase Dashboard → Authentication → Settings** (cannot be toggled via SQL).
> 2. **After next season's reset** (once the duplicate `"Suleymon"` row in `public.managers` is cleared), run:
>    `CREATE UNIQUE INDEX managers_manager_name_lower_uidx ON public.managers (LOWER(manager_name));`

Use this checklist as reference for the project's Supabase schema, RLS policies, RPCs, and storage buckets.

---

## 1. Inferred Schema Map (15 Tables Referenced by the App)

| Table | Key Columns Used | Current Client/Backend Operations |
| --- | --- | --- |
| `managers` | `user_id` (UUID, auth FK), `manager_name`, `league_id` | `SELECT`, `INSERT` (signup), `UPDATE league_id` (create/join/leave league) |
| `leagues` | `league_id`, `league_name`, `league_owner`, `forfeit`, `locked`, `draft_order` (jsonb UUIDs), `pick_turn`, `pick_direction`, `draft_complete` | `SELECT`, `INSERT` (create), `UPDATE` (draft order, begin draft, forfeit, pick turn/direction, draft_complete), `DELETE` (owner leave) |
| `teams` | `team_id`, `league_id`, `team_owner`, `team_name` | `SELECT`, `INSERT` (create team), `DELETE` (leave league) |
| `team_players` | `roster_id`, `league_id`, `team_id`, `player_name`, `points`, `joined_at`, `left_at` | `SELECT`, `INSERT` (draft pick), mutated by trade RPCs & `master_update` |
| `players` | `name`, `region`, `cum_points`, `qualified` | `SELECT` only |
| `events` | `id`, `name`, `tier`, `start_weekend`, `end_date`, `image`, `complete` | `SELECT` only |
| `score_history` | `id`, `player`, `event`, `rank`, `points` | `SELECT` only |
| `distributions` | `tier`, `dist` | Admin CLI (`SELECT`) |
| `global_stats` | `run_at`, `managers_count`, `leagues_count`, `trades_count`, `unique_players_picked`, `best_scoring_team`, `players_by_region`, `most_picked_players`, `least_picked_players` | `SELECT` only |
| `system_state` | `blocking`, `warning_message`, `banner_message`, `version`, `min_version`, `updated_at` | `SELECT` only |
| `league_history` | `league_id`, `message`, `created_at` | `SELECT` (triggers/RPCs write it) |
| `league_chat` | `id`, `league_id`, `sender`, `message`, `created_at` | `SELECT`, `INSERT` |
| `trade_windows` | `id`, `start_date`, `end_date` | `SELECT` only |
| `trade_requests` | `request_id`, `initiator_id`, `receiver_id`, `league_id`, `initiator_player`, `receiver_player`, `trade_window_id`, `created_at` | `SELECT`, `INSERT`, `DELETE` (reject/cancel) |
| `trades` | `trade_id`, `league_id`, `trade_window_id`, `initiator_id`, `receiver_id`, `initiator_player`, `receiver_player`, `completed_at` | `SELECT` only (trade RPCs insert) |

---

## 2. RLS Policy Audit Checklist

Because `SUPABASE_ANON_KEY` is public (and used by browser Realtime), **assume any user can call PostgREST directly with their own JWT** and bypass the Node backend. Verify RLS is **enabled** on every table above:

### A. Strictly Read-Only Tables for Clients
Ensure RLS is enabled with `SELECT` for `authenticated` only, and **zero** `INSERT` / `UPDATE` / `DELETE` policies:
- `players`
- `events`
- `score_history`
- `distributions`
- `global_stats`
- `system_state`
- `trade_windows`
- `league_history`
- `trades`

### B. Writable Tables — Check Exact Abuse Vectors
1. **`managers`**
   - `INSERT`: `auth.uid() = user_id` AND `league_id IS NULL`.
   - `UPDATE`: Restrict direct updates so a user cannot set `league_id` to an arbitrary/full/locked league or rename themselves to collide with someone else. Ideally move `create/join/leave` into `SECURITY DEFINER` RPCs and remove direct `UPDATE` on `managers`.
2. **`leagues`**
   - `SELECT`: Only members of the league (or allow `SELECT` on unlocked leagues by `league_id` for joining, or handle `join_league` in an RPC so non-members cannot enumerate leagues).
   - `UPDATE`: **Critical** — currently `pickPlayer()` updates `pick_turn`, `pick_direction`, and `draft_complete` from the client/backend using the user's JWT! If RLS allows any league member to `UPDATE leagues`, a malicious user can overwrite `forfeit`, `draft_order`, `locked`, or `league_owner`.
   - `DELETE`: Only `auth.uid() = league_owner` AND `locked = false` AND member count = 1 (or move to RPC).
3. **`teams`**
   - `INSERT`: `auth.uid() = team_owner` AND user belongs to `league_id`.
   - `DELETE`: `auth.uid() = team_owner` AND league is not `locked`.
4. **`team_players`**
   - `INSERT`: **Critical** — if RLS allows direct `INSERT` by team owners, a user can draft >5 players, draft already-taken players, pick out of turn, or insert custom `points` / backdated `joined_at`! Move `pick_player` to an atomic RPC and drop direct `INSERT`/`UPDATE`/`DELETE` policies.
5. **`league_chat`**
   - `SELECT`: Only users whose `managers.league_id = league_chat.league_id`.
   - `INSERT`: Must verify `managers.league_id = league_chat.league_id` **AND** `sender = (SELECT manager_name FROM managers WHERE user_id = auth.uid())` so users cannot spoof another manager's name directly against PostgREST.
6. **`trade_requests`**
   - `SELECT`: `auth.uid() = initiator_id OR auth.uid() = receiver_id`.
   - `INSERT`: `auth.uid() = initiator_id` (and ideally move `create_player_request` to an RPC that validates active window, same league, ownership, and 2-trade limit atomically).
   - `DELETE`: `auth.uid() = receiver_id OR auth.uid() = initiator_id`.

### C. Storage Buckets
- **`avatars` bucket**:
  - `SELECT`: Public or authenticated read.
  - `INSERT` / `UPDATE` / `DELETE`: Restrict object path to `name = auth.uid()::text || '.webp'` so users cannot overwrite or delete another user's avatar.
- **`events` bucket**:
  - Public/authenticated read only; no client writes.

### D. Realtime Channels (`realtime.messages`)
- Verify your `realtime.messages` RLS policy checks that `auth.uid()` is a member of the `<league_id>` parsed from topics `realtime:league:<league_id>:chat` and `realtime:league:<league_id>:history`.

---

## 3. Atomic RPC Migration Checklist (Prevent Bypass + Race Conditions)

You already use atomic RPCs for `accept_trade_request`, `execute_pool_trade`, and `master_update`. Move these multi-step mutations into `SECURITY DEFINER` Postgres functions (`SET search_path = public`) so validation + writes happen in one locked transaction:

1. **`pick_player(p_player_name text)`** — Lock `leagues` row (`FOR UPDATE`), verify `locked = true`, `draft_complete = false`, `pick_turn = auth.uid()`, verify player exists and is unclaimed in `team_players` (`left_at IS NULL`), verify team has `< 5` active players, compute snake draft `next_pick` / `pick_direction` / `draft_complete`, and insert into `team_players`.
2. **`create_league(p_league_name text)`** — Validate format, check `managers.league_id IS NULL`, insert into `leagues`, update `managers.league_id`.
3. **`join_league(p_league_id uuid)`** — Lock `leagues` row (`FOR UPDATE`), verify `locked = false`, verify member count `< 5`, check `managers.league_id IS NULL`, update `managers.league_id`.
4. **`leave_league()`** — Lock `leagues` row, verify `locked = false`, delete user's team, and if owner verify count = 1 before deleting league else set `managers.league_id = NULL`.
5. **`begin_draft()`** — Verify owner, `!locked`, `draft_order` matches current league members count `>= 2`, set `locked = true`.
6. **`create_player_request(...)`** — Validate active trade window, same league, both players owned, and `< 2` completed trades for both parties in one transaction.

---

## 4. Schema Constraints & Performance Indexes to Verify

- **Unique Constraints**:
  - `managers(manager_name)` (case-insensitive unique index `LOWER(manager_name)` prevents lookalike impersonation).
  - `teams(league_id, team_owner)` (one team per manager per league).
  - Partial unique index on `team_players(league_id, player_name) WHERE left_at IS NULL` (hard DB guarantee that two managers in the same league can never hold the same active player concurrently).
  - `leagues(league_name)` if league names are meant to be unique, or `trade_requests` duplicate-request protection.
- **Query Indexes** (for snappy reads at scale):
  - `score_history(event)` and `score_history(player)`
  - `team_players(team_id)` and `team_players(league_id, left_at)`
  - `league_chat(league_id, created_at)`
  - `league_history(league_id, created_at)`
  - `trades(league_id, trade_window_id)`
  - `trade_requests(initiator_id)` and `trade_requests(receiver_id)`
- **Cascade / Cleanup**:
  - Ensure `teams.league_id -> leagues.league_id` and `team_players.team_id -> teams.team_id` / `league_history` / `league_chat` have predictable `ON DELETE CASCADE` behavior when an owner deletes an empty league.

---

## 5. Remaining Non-Supabase Production Tasks (Optional Later)

1. **Server-Side Realtime SSE Relay**: Move the Supabase WebSocket subscription in `web/frontend/src/lib/controllers/realtimeListener.js` behind a backend `/api/league/stream` SSE endpoint so `access_token` never leaves `httpOnly` cookies.
2. **Backend Rate Limiting**: Add `express-rate-limit` on `/api/auth/login`, `/api/auth/signup`, and `/api/auth/avatar`.
3. **Production Hosting**: Bind `web/backend/server.js` to `127.0.0.1` behind HTTPS/reverse proxy, configure `.env` (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `BACKEND_URL`, `FRONTEND_ORIGIN`), and optionally convert static `players/*.jpg` to `.webp` for faster mobile loads.
4. **Live Authenticated E2E Pass**: Once your Supabase audit is done, sign in and test `/home`, `/league`, `/leaderboards` (including `Export League` PNG), `/players`, `/globals`, `/events`, `/qualified`, and `/trades`.
