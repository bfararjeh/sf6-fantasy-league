# SF6 Fantasy League — Future Features Roadmap

This document locks in the finalized **feature & quality-of-life roadmap** to implement after your codebase review and alongside/around the frontend overhaul.

Related docs:
- **[CHANGE_NOTES.md](./CHANGE_NOTES.md)** — everything built, fixed, and hardened so far
- **[TODO_NOTES.md](./TODO_NOTES.md)** — deferred UI overhaul tweaks and optional pre-launch hardening
- **[REPO_REVIEW_ORDER.md](./REPO_REVIEW_ORDER.md)** — ordered 7-part codebase walkthrough checklist
- **[HOSTING_NOTES.md](./HOSTING_NOTES.md)** — local setup + Railway/Namecheap deployment steps

---

## Tier 1 — Headline Features

### 1. Multi-League Support
Right now `managers.league_id` restricts every user to **one league at a time**.
- **Database Migration**:
  - Replace single-FK `managers.league_id` with a `league_members (league_id, user_id, joined_at)` join table (`PRIMARY KEY (league_id, user_id)`).
  - Replace `private.my_league_id()` with `private.is_league_member(p_league_id uuid)` for RLS policies across `leagues`, `teams`, `team_players`, `league_chat`, `league_history`, `trades`, and `realtime.messages`.
  - Update all game RPCs (`create_league`, `join_league`, `leave_league`, `kick_member`, `assign_draft_order`, `begin_draft`, `reset_draft`, `set_forfeit`, `create_team`, `pick_player`, `create_player_request`, `accept_trade_request`, `execute_pool_trade`) to accept an explicit `p_league_id uuid` (checking `is_league_member` inside the transaction).
  - *(Good news: `teams` already enforces `UNIQUE (league_id, team_owner)` and `BaseService.getMyTeam()` already scopes lookups by `league_id`.)*
- **Backend & Frontend**:
  - Add `GET /api/leagues` returning all leagues the user belongs to (with draft status & team summary).
  - Track the user's active league selection (cookie/query param + header switcher) so `/league`, `/leaderboards`, `/trades`, `/events` (League tab), and `/players` ownership all operate smoothly across multiple leagues.

### 2. Global Leaderboard & Season Hall of Fame
- **Global Team Leaderboard (`/globals`)**:
  - Expand `compute_global_stats()` (or add a dedicated public view/query) from showing `#1 Global Best Team` only to ranking the **Top N global teams** across all leagues, plus surfacing the signed-in user's own global rank (`#X of Y` across each of their leagues/teams).
- **Season Hall of Fame**:
  - Add a `public.hall_of_fame` table archiving each completed season's `#1` global winner (`season`, `user_id`, `username`, `teamname`, `league_name`, `total_points`, `roster_snapshot` jsonb, `archived_at`).
  - Add a **1-click "Archive Season #1 Winner"** action in `web/admin` before rolling over to the next season so past champions live permanently on `/globals`.

---

## Tier 2 — Core Gameplay, Stats & Utility Upgrades

### 3. Richer Stats & Visual Breakdowns *(High Priority During UI Overhaul)*
We already collect rich tournament, tenure, and trade data in `score_history`, `team_players`, `trades`, and `global_stats` — surface more of it cleanly:
- **Per-Event Team Breakdown**: On `/leaderboards`, inspect how many points a manager's roster earned at each individual CPT event (not just season total).
- **Season League-Race Chart**: Cumulative points-over-time multi-line chart comparing all leaguemates across the season.
- **Event & Team Highlights**: Tournament MVP / biggest single-event haul, best value draft pick, and trade net points gained/lost after a swap.

### 4. Pre-Draft Kick Member (League Owner Control)
- Add an owner-only `public.kick_member(p_league_id uuid, p_target_user_id uuid)` Postgres RPC + `POST /api/league/kick` endpoint.
- Strictly permitted **only while `locked = false`** (pre-draft lobby): removes the member, deletes their empty team if created, clears stale `draft_order`, and logs to `league_history`.

### 5. Trade Notes & Trade Email Notifications
- **Trade Notes**: Add an optional short `note` column (`<= 120` chars, sanitized/escaped on render) on `trade_requests` (and optionally carried onto `trades`) so managers can include context on U2U offers.
- **Email Alerts on Trades**: Send transactional emails (e.g. via Resend / SMTP from `web/backend`) when a user receives, accepts, or rejects a U2U trade request, with a simple opt-in/opt-out preference flag on `managers`.

### 6. Account Settings & In-App Password Reset (`/reset-password`)
- Add a `/reset-password` route (or handle the Supabase recovery callback cleanly in-app) so the `"Forgot password?"` emails from `/login` complete end-to-end inside the app.
- Add **Change Password** (and optionally email) inside account settings while logged in.
- *Keep `manager_name` immutable* because historical `league_chat.sender` rows and league feed messages store display names directly.

---

## Tier 3 — Low-Priority Draft Room QoL

### 7. Live Draft Board & Flexible Team Naming
- **Live Draft Board**: Show a compact live grid of every leaguemate's picks directly inside `/league` while drafting so players don't have to leave the draft view to see who picked whom.
- **Flexible Team Naming**: Allow naming or renaming your team anytime during pre-draft / before `draft_complete = true` (rather than waiting for Pick #1).

---

## Explicitly Out of Scope (Not Building)

Agreed to skip:
- Global unique username index across all accounts (keys use `user_id` UUID)
- Configurable draft/roster sizes (draft rules remain fixed)
- U2U counter-offer shortcut UI
- Blocking/locking trades during live tournament weekends (main trade windows don't overlap)
- Capcom Cup qualification bonus points or character/sponsor tags
- Navigation bar notification badges
- Username renaming
