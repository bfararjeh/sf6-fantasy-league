# SF6 Fantasy League — System Design & User Functionality Critique

This document critiques the end-to-end **user-facing workflows, game rules, and state transitions** across the app — covering league setup, snake drafts, trading, scoring/leaderboards, events, auth/profiles, and the local admin tool.

Related docs:
- [REVIEW_NOTES.md](./REVIEW_NOTES.md) — new web infrastructure, bug fixes, and mobile additions
- [SUPABASE_AUDIT_NOTES.md](./SUPABASE_AUDIT_NOTES.md) — RLS policies, atomic RPC migrations, and DB indexes

Severity tags:
- **[BUG]** — Broken or inconsistent behavior users can trigger today.
- **[DESIGN GAP]** — Missing rule or recovery path that creates dead-ends or unfair states.
- **[UX]** — Friction or missing context that makes it harder for users to decide and act.
- **[VERIFY]** / **[MAINTENANCE]** — Behavior to double-check against Postgres or future-proof before Season XIV.

---

## 1. League & Draft System

Files: `web/backend/services/leagueService.js`, `web/backend/services/teamService.js`, `web/frontend/src/routes/league/+page.svelte`, `web/frontend/src/routes/league/+page.server.js`

### Bugs
1. **[BUG — Draft Deadlock] Stale `draft_order` passes `beginDraft()`**
   - **Where**: `web/backend/services/leagueService.js:285-301` (`beginDraft`)
   - **What happens**: `beginDraft()` checks `if (managers.length !== league.draft_order.length)`, **not** set equality of manager UUIDs. If the owner assigns `[A, B, C]`, then `C` leaves and `D` joins, the lengths are still equal (`3 === 3`). Starting the draft sets `locked = true` and `pick_turn` eventually advances to the departed `C` — permanently deadlocking the draft while `leaveLeague()` is blocked (`locked = true`).
   - **Fix**: Verify exact UUID set equality between `managers.map(m => m.user_id)` and `league.draft_order`, and clear `draft_order` / `pick_turn` whenever a member joins or leaves (`joinLeague`, `leaveLeague`).

2. **[BUG — Partial Failure] Non-atomic `pickPlayer()` write order**
   - **Where**: `web/backend/services/teamService.js:154-183`
   - **What happens**: `pickPlayer()` writes `leagues.draft_complete` first, then `leagues.pick_turn`/`pick_direction`, and inserts into `team_players` *last*. If the `team_players` insert fails (for instance, due to a unique constraint or transient DB error), the turn advances or the draft marks complete even though the user never received their player.
   - **Fix**: Move `pickPlayer()` into a single `SECURITY DEFINER` Postgres RPC using `SELECT ... FOR UPDATE` on `leagues` (also listed in `SUPABASE_AUDIT_NOTES.md`).

3. **[BUG — Draft Picker UX] Draft picker displays already-drafted players**
   - **Where**: `web/frontend/src/routes/league/+page.server.js:13`, `web/frontend/src/routes/league/+page.svelte:158-165`
   - **What happens**: The draft picker loads `/api/leaderboard/players` (every player in the database) without excluding players already claimed in the league (`team_players` where `left_at IS NULL`). Users can click an already-drafted player and only find out after hitting **Pick** (`"This player has already been picked!"`).
   - **Fix**: Return unclaimed league players for the draft list (or gray out taken players with owner labels) and display each player's `cum_points` + `region` directly in the draft picker.

4. **[BUG — Backend Enforcement] `setForfeit()` never enforces `locked`**
   - **Where**: `web/backend/services/leagueService.js:327-345`, `web/frontend/src/routes/league/+page.svelte:266`
   - **What happens**: The Begin Draft confirmation modal explicitly promises *"preventing the changing of the forfeit"* once locked, and the frontend hides **Settings**, but `LeagueService.setForfeit()` queries `locked` and never throws `if (league.locked)`. A direct API call can change the forfeit mid-season.
   - **Fix**: Add `if (league.locked) throw new Error("Cannot change forfeit once the draft has begun.");` on the backend.

### Design Gaps & UX Friction
5. **[DESIGN GAP — No AFK / Draft Recovery]**
   - **What happens**: Once `locked = true`, there is no pick timer, auto-pick fallback, owner skip/kick, ownership transfer, or owner draft-reset/abort. If one member goes AFK during the draft (or quits after joining), the league is permanently stuck.
   - **Fix**: Add at least an owner "Cancel / Reset Unfinished Draft" control before draft completion, and/or an owner "Transfer Ownership" + optional per-pick clock.

6. **[UX — Team Creation Gated Behind First Turn]**
   - **Where**: `web/frontend/src/routes/league/+page.svelte:585-606`
   - **What happens**: Managers cannot create/name their team while waiting in the pre-draft lobby — the form only appears once `isMyPick && !hasTeam`. Allowing every member to name their team upon joining prevents idle waiting and avoids empty teams missing from Leaderboards.

7. **[UX — Manual CSV Draft Order & Strict Name Regex]**
   - **Where**: `web/frontend/src/routes/league/+page.svelte:550`, `leagueService.js:73`, `teamService.js:66`
   - **What happens**: Owners must manually type comma-separated usernames (`Alice, Bob, Charlie`) rather than dragging cards or clicking a **Randomize Order** button. Additionally, `createThenJoinLeague()` and `createTeam()` validate `/^[\w']+$/`, rejecting spaces (while `setForfeit()` allows spaces via `/^[\w' ]+$/`).

8. **[UX — Raw UUID Invites & Single-League Limit]**
   - **Where**: `web/frontend/src/routes/league/+page.svelte:457-459`
   - **What happens**: Users have to copy/paste raw 36-char UUIDs to join a league instead of clicking a copy-invite button / shareable URL (`/league?join=<uuid>`). Long-term, storing a single `league_id` on `managers` also restricts users to 1 league at a time with no clean season archive/rollover flow.

---

## 2. Trading System

Files: `web/backend/services/tradeService.js`, `web/frontend/src/routes/trades/+page.svelte`, `web/frontend/src/routes/league/+page.svelte`

### Bugs
1. **[BUG — Mid-Draft Trading]**
   - **Where**: `web/backend/services/tradeService.js:70-185` (`createPlayerRequest`), `227-268` (`createPoolRequest`), `web/frontend/src/routes/trades/+page.svelte`
   - **What happens**: Neither `createPlayerRequest()`, `createPoolRequest()`, nor the `/trades` UI checks `league.draft_complete === true`. If a trade window is active while a league is partway through its draft (as soon as a manager has ≥1 drafted player), members can trade before drafting all 5 slots.
   - **Fix**: Enforce `league.draft_complete === true` in both `TradeService` methods and surface a clear `"Complete your draft before trading"` state on `/trades`.

2. **[BUG — Stale Requests Across Trade Windows]**
   - **Where**: `web/backend/services/tradeService.js:18-26` (`getOpenRequests`)
   - **What happens**: `getOpenRequests()` fetches all `trade_requests` involving `userId` without filtering by the currently active `trade_window_id`. Pending offers from an earlier closed window still show up when the next trade window opens.
   - **Fix**: Filter `getOpenRequests()` by active window ID (and expire/ignore stale window IDs in `accept_trade_request` if the RPC doesn't already check `trade_window_id`).

3. **[BUG — Locked Out of Cancelling/Rejecting Requests at `0` Remaining Trades]**
   - **Where**: `web/frontend/src/routes/trades/+page.svelte:460`
   - **What happens**: The top-level view branch renders the **Countdown Page** whenever `!currentWindow || tradesRemaining === 0`. As soon as a user finishes their 2nd trade in a window, they can no longer enter `Manager Trade` (`subView = "utu"`) to cancel their own pending outgoing offers or reject incoming ones.
   - **Fix**: Keep **Manager Trade** inbox/outbox accessible (while disabling creating/accepting new trades when `tradesRemaining === 0`).

4. **[BUG — Self-Trades & Request Spam]**
   - **Where**: `web/backend/services/tradeService.js:70-185`
   - **What happens**: `createPlayerRequest()` never rejects `initiatorId === receiverId`, and it only checks completed `trades.length >= 2` — it doesn't block duplicate identical `trade_requests` or cap open outgoing spam.

5. **[BUG — Misleading Pre-Draft Copy & Hardcoded `"00:00 UTC"`]**
   - **Where**: `web/frontend/src/routes/trades/+page.svelte:370, 469-471`
   - **What happens**: If a user is in a league before anyone has created a team/drafted (`standings.length === 0`), `/trades` renders `"You can't trade if you're not in a league!"`. Separately, lines 469 and 471 hardcode `"00:00 UTC"` in the window open/close text instead of formatting the actual hour/minute of `start_date`/`end_date`.

6. **[BUG — Re-Acquired Player Stat Cache Collision]**
   - **Where**: `web/frontend/src/routes/league/+page.svelte:372-388`
   - **What happens**: `statTimelineCache` is keyed solely by `player.id` (`player_name`), not `${player.id}|${player.joined_at}|${player.left_at || ''}`. If a manager trades a player away and later re-acquires the same player, clicking the active vs. former portrait serves the wrong cached tenure timeline.

### Design Gaps & UX Friction
7. **[UX — Blind Trading (Missing Player Context)]**
   - **Where**: `web/frontend/src/routes/trades/+page.svelte:577-616, 808-844`
   - **What happens**: Market Trade (`utp`) and Manager Trade (`utu_create`) only display portraits and player names — **not** season `cum_points`, region, or qualified status. Managers have to switch back to `/players` to check points before offering or accepting a trade.

8. **[UX — No Trade Notifications or Realtime Sync on `/trades`]**
   - **Where**: `web/frontend/src/routes/trades/+page.svelte`, `web/frontend/src/lib/components/FooterNav.svelte`
   - **What happens**: Incoming trade offers never notify the receiver anywhere outside `/trades` (and `/trades` itself has no Realtime subscription, requiring manual Refresh). Adding a badge on the `Trades` nav button when `incomingRequests.length > 0` during an active window makes U2U trading much livelier.

9. **[VERIFY — Roster Cutoff Timing vs. `master_update()`]**
   - **Where**: `web/backend/services/eventService.js:104, 194`
   - **Check**: `getUserEventScores` and `getLeagueEventScores` award points for players with `joined_at <= event.start_weekend && (left_at === null || left_at > event.start_weekend)`. Verify in Supabase that your `master_update()` / `team_players` triggers use the same `start_weekend` timestamp cutoff if a trade happens while a tournament is already running (`start_weekend <= now <= end_date`).

---

## 3. Leaderboards, Scoring & Stats

Files: `web/backend/services/leaderboardService.js`, `web/backend/services/teamService.js`, `web/frontend/src/routes/leaderboards/+page.svelte`, `web/frontend/src/lib/components/ExportLeagueModal.svelte`, `web/frontend/src/lib/components/PlayerStatCard.svelte`, `web/frontend/src/routes/players/+page.svelte`, `web/frontend/src/routes/globals/+page.svelte`, `web/frontend/src/routes/qualified/+page.svelte`

### Bugs
1. **[BUG — Conflicting `total_points` Formulas]**
   - **Where**: `web/backend/services/teamService.js:50` vs. `web/backend/services/leaderboardService.js:93`
   - **What happens**: `TeamService.getFullTeamInfo()` sums points from **active players only** (`active.reduce(...)`), while `LeaderboardService.getLeaguemateStandings()` sums **all roster rows (active + former)** (`entry.players.reduce(...)`).
   - **Fix**: Align both to include former players' earned tenure points (standard fantasy behavior so points scored while a player was on your roster aren't erased after a trade).

2. **[BUG — Teams With 0 Picks Vanish From Standings & Trade Partner List]**
   - **Where**: `web/backend/services/leaderboardService.js:50-72`
   - **What happens**: `getLeaguemateStandings()` initializes `standings[teamId]` inside `for (const row of rosters)` over `data.flatMap(t => t.roster || [])` instead of iterating over `data` (`teams`). Any manager who created a team before making a pick has 0 `team_players` rows and is omitted from `/leaderboards`, `ExportLeagueModal`, and `/trades`.

3. **[BUG — Former Players Accordion Keyed by `team_name` Instead of Unique ID]**
   - **Where**: `web/frontend/src/routes/leaderboards/+page.svelte:36-42, 170, 175`
   - **What happens**: `expandedFormer` is keyed by `team.team_name`. Two managers with identically named teams toggle each other's accordion together (key by `team.user_id`).

4. **[BUG — Export League PNG Totals Don't Visibly Add Up After Trades]**
   - **Where**: `web/frontend/src/lib/components/ExportLeagueModal.svelte:97-125`
   - **What happens**: The exported PNG prints `team.total_points` (active + former points) alongside only the 5 active player squares (`p.points`). When a team has made trades, the 5 numbers shown don't add up to `total_points`, with no `"Former Players: +X pts"` subtitle explaining the difference.

5. **[BUG — `PlayerStatCard` Average & "Events Played" Misleading Math]**
   - **Where**: `web/frontend/src/lib/components/PlayerStatCard.svelte:25-27, 72`, `web/backend/services/eventService.js:245-254`
   - **What happens**:
     - `avgGained` divides `points` (`players.cum_points` or `team_players.points`) by `timeline.length` (the number of events *where that player scored* after hardcoded March 1). Any pre-March-1 event is stripped from `timeline` even if it's included in `cum_points`, inflating `AVG. Pts/Event`.
     - `timeline` only contains events present in `score_history` (scoring finishes), not tournaments attended without cashing/top-64. Labeling it **"Events Played"** and **"Worst Event"** is slightly misleading (it's really **Events Scored In** / **Lowest Scoring Finish**).

### UX & Depth Gaps
6. **[UX — Player Pool Hides Points & League Ownership]**
   - **Where**: `web/frontend/src/routes/players/+page.svelte:126-170`
   - **What happens**: Even when sorted by **Sort: Points**, player cards only show Name + Region + Flag — `cum_points` isn't visible until you click into a player's detail page. It also doesn't indicate whether a player is **Drafted by [Manager]** or **Free Agent** in your league, nor offer Region / Free-Agent / Qualified filters.

7. **[UX — Global Stats & Qualified Page Improvements]**
   - **Where**: `web/frontend/src/routes/globals/+page.svelte`, `web/frontend/src/routes/qualified/+page.svelte:17-24`
   - **Observations**:
     - `/globals` only highlights `#1` Global Best Team — adding a Top 10 global leaderboard + your own team's global rank would make global competition tangible.
     - `/qualified` hardcodes `48` slots (`while (padded.length < 48) ... slice(0, 48)`), doesn't show a `X / 48 Qualified` header count, cards aren't clickable to view player timelines, and players currently on your own fantasy team aren't highlighted.

---

## 4. Events & Timelines

Files: `web/backend/services/eventService.js`, `web/frontend/src/routes/events/+page.svelte`

### Bugs & UX Issues
1. **[BUG — Silent Filtering of Ranks 33–64 in Event Standings]**
   - **Where**: `web/backend/services/eventService.js:55-57`
   - **What happens**: `getEventStandings()` runs `if (scoreHistory.length < 64) scoreHistory = scoreHistory.filter((e) => e.rank <= 32);`. If you record top 48 (or 63 rows due to ties/partial brackets) in `score_history`, ranks 33–49 are silently hidden from the **All** tab. Either display all scored rows for the event or enforce an explicit cutoff consistently.

2. **[BUG — Event League Tab Ignores Ties]**
   - **Where**: `web/frontend/src/routes/events/+page.svelte:565`
   - **What happens**: `/leaderboards` uses `applyRanks()` so tied scores share `#1`, whereas `/events` (League tab) renders `#{idx + 1}` sequentially, breaking ties arbitrarily by object order.

3. **[UX — Mobile Hover-Only Names (`tooltip`) on Events & Trade History]**
   - **Where**: `web/frontend/src/routes/events/+page.svelte:507-512, 574-580`, `web/frontend/src/routes/trades/+page.svelte:402-442`
   - **What happens**: Player names in Event **All** standings and Event **League** rows (and avatars/players in **Trade History**) are only shown via desktop hover tooltips (`HoverImage` `tooltip`), making them unreadable on mobile/touchscreens.

4. **[UX — Pending Results UX & Multi-Event Months]**
   - **Where**: `web/frontend/src/routes/events/+page.svelte:62-71, 92-95`
   - **What happens**:
     - An event whose date has passed shows `"Past Event"` even if `complete = false`, so clicking **All/Me/League** throws `"This tournament is not complete yet!"` instead of showing an `"Awaiting Scores"` badge.
     - The 13-month timeline uses `events.findIndex(...)`, so clicking a month containing multiple tournaments only ever jumps to the *first* event in that month.

5. **[MAINTENANCE — Hardcoded Season Constants]**
   - **Where**: `web/backend/services/eventService.js:1, 245`, `web/frontend/src/routes/events/+page.svelte:240`, `web/frontend/src/routes/players/+page.svelte:83`
   - **What happens**: `SEASON = 13`, `"CPT Season XIII"`, and the `March 1` season start date are hardcoded across backend and frontend files. Moving season metadata into `system_state` (or deriving from `events`) avoids code edits every CPT season.

---

## 5. Auth, Profile, Chat & Navigation

Files: `web/backend/services/signupService.js`, `web/backend/services/baseService.js`, `web/backend/services/leagueService.js`, `web/frontend/src/routes/login/+page.svelte`, `web/frontend/src/lib/components/FooterNav.svelte`

### Bugs & UX Issues
1. **[BUG — Orphaned Auth Users on Failed Signup]**
   - **Where**: `web/backend/services/signupService.js:24-47`
   - **What happens**: `signup()` calls `supabase.auth.signUp()` first and then inserts into `managers`. If `managers` insert fails (duplicate `manager_name`, DB error, or if email confirmation is turned on in Supabase so `authData.session === null` triggers an RLS failure on `managers`), the auth user stays trapped in `auth.users` with **no** `managers` row — subsequent signups fail with `"User already registered"` and logins fail with `"Manager profile not found."`.
   - **Fix**: Attach a Postgres `AFTER INSERT ON auth.users` trigger to create the `managers` row atomically from `raw_user_meta_data->>'manager_name'`, or verify username availability before calling `signUp()`.

2. **[UX — Strict Chat Character Regex & Inverted Scroll Direction]**
   - **Where**: `web/backend/services/leagueService.js:390`, `web/frontend/src/routes/league/+page.svelte:154, 812-834`
   - **What happens**:
     - `sendChatMessage()` validates `/^[A-Za-z0-9 .,!?#*'|]{1,128}$/`. Common chat inputs like `-` (`"2-0"`, `"ft-5"`), `:` (`":)"`, `"10:30"`), parentheses `()`, quotes `""`, `@`, `/`, `+`, `%`, and emojis are all rejected with `"Message contains illegal characters."`. Because the Svelte frontend already escapes all HTML (`escapeHtml`), allowing standard printable text (or relaxing the whitelist) is safe.
     - `getLeagueChat()` / `getLeagueHistory()` fetch unbounded history with no `.limit(...)`, and `mergedFeed` sorts newest-first while the input box sits at the bottom.

3. **[UX — Missing Account Self-Service & Strict Square Avatar Rejections]**
   - **Where**: `web/frontend/src/routes/login/+page.svelte`, `web/backend/services/baseService.js:47-50`
   - **What happens**:
     - There is no **"Forgot Password"** flow on `/login`, nor an account settings dialog to change password or manager name.
     - `assignAvatar()` rejects any non-square image (`"Avatar must be square (1:1 aspect ratio)."`), whereas `sharp` is already installed and can automatically center-crop (`fit: "cover"`) to e.g. `512x512` WebP instead of making users crop photos externally.

4. **[UX — No Active Tab Highlight or Action Badges in FooterNav]**
   - **Where**: `web/frontend/src/lib/components/FooterNav.svelte`
   - **What happens**: The bottom navigation bar doesn't indicate the currently active route (`$page.url.pathname`) or show notifications when it's your turn to draft or when you have pending incoming trade requests.

---

## 6. Local Admin Tool Note

File: `web/admin/services/scoreHandler.js`

- **[VERIFY — Unmatched / New Players Foreign Key]**: If `score_history.player` has a foreign key to `players(name)` in Postgres, submitting any row marked `NEW / UNMATCHED` in `web/admin/` will fail the insert until that player exists in `players`. If new breakout players appear mid-season, consider adding a quick `"Create Player"` modal/button inside `web/admin/` (and uploading their portrait to `static/players/` or Supabase Storage).

---

## 7. Suggested Priority Order

### P0 & Functional Bugs (Completed)
- [x] Validate UUID set equality in `beginDraft()` and clear `draft_order` on join/leave (`begin_draft`, `join_league`, `leave_league` RPCs).
- [x] Move `pickPlayer()` into an atomic Postgres RPC (`pick_player` + `teamService.js`).
- [x] Enforce `draft_complete === true` before allowing trades (`accept_trade_request`, `execute_pool_trade`, `create_player_request`, `trades/+page.svelte`).
- [x] Align `total_points` between `TeamService` and `LeaderboardService`, include 0-pick teams in `getLeaguemateStandings()`, and key `expandedFormer` by `user_id`.
- [x] Filter `trade_requests` by active `trade_window_id`, reject self-trades, and let users cancel/reject requests even when `tradesRemaining === 0` (plus fix `completed_at IS NULL` trade-limit bug in Postgres and `statTimelineCache` tenure key).
- [x] Enforce `if (league.locked)` in `set_forfeit` RPC and add atomic `on_auth_user_created` signup trigger (`handle_new_auth_user` + `signupService.js`).
- [x] Hide already-drafted players in the `/league` draft picker (`routes/league.js`, `routes/league/+page.svelte`).
- [x] Remove silent `< 64` rank-32 truncation in `EventService.getEventStandings()` and align `eventService.js` tenure cutoff bounds (`joined_at < start_weekend` / `left_at >= start_weekend`) with Postgres `update_team_points()`.
- [x] Apply `applyRanks()` tie-aware ranking on `/events` League tab and show `"Awaiting Scores"` for incomplete past events (`routes/events/+page.svelte`).
- [x] Display `(+X former pts)` breakdown in `ExportLeagueModal` HTML preview and exported PNG, and fix `PlayerStatCard` `avgGained` to sum displayed `timeline` points.

### P1 — High-Impact UX & Systems Features Audit (Up Next)
1. Show `cum_points` + `region` in the `/league` draft picker and on `/players`, `/trades` (U2P & U2U), and `/events` (visible text under portraits for mobile instead of hover-only tooltips).
2. Relax `sendChatMessage()` regex (backend + Postgres `league_chat` check) so normal punctuation (`-`, `:`, `()`, quotes, `@`, `%`) works cleanly.
3. Auto-center-crop non-square avatars in `BaseService.assignAvatar()` using `sharp`.
4. Add `"Add Draft Order by Drag/Randomize"` and copyable `/league?join=<id>` invite links (plus pre-draft team creation if desired).

### P2 — Polish & Next-Season Maintainability
1. Add `"Forgot Password"` on `/login`, active tab styling in `FooterNav.svelte`, and Top-10 / user rank on `/globals`.
2. Parameterize `SEASON` / season start date from DB instead of hardcoding `13` / `March 1`.
