# SF6 Fantasy League — To-Do, Future Features & Hosting Notes

Everything remaining before/during the UI overhaul and production launch lives in this doc. For local setup commands, see **[README.md](../README.md)**.

---

## 1. Deferred UI / UX Overhaul Items

*(Intentionally held back so we don't redo styling twice before your frontend redesign.)*

- [ ] **App Shell & 5-Hub Redesign**:
  - Replace the bottom footer with a **collapsible left sidebar** (collapses cleanly on mobile) and tighten content max-width (`~1024px–1120px` centered).
  - Slim down the top header banner (keep the flavour quotes + announcement banner, just smaller).
  - Consolidate the 11 routes into **5 clean hubs**: **Dashboard** (overview of most important info), **League** (all league/team/draft/standings/trades/chat), **Events** (schedule + qualified), **Players**, and **Global** (all global stats + Hall of Fame).
- [ ] **Event Image Flicking & Load Speed**:
  - Serve public event `.webp` logos directly from Supabase Storage's public CDN URL instead of double-proxying through SvelteKit -> Express.
  - Wrap the carousel `<img>` in `{#key currentEvent.id}` so the previous tournament's logo never lingers while a new image loads.
  - Preload neighboring (or all season) event logos on `/events` mount for instant flicking.
- [ ] **Interactive Draft Order & Lobby Invite Flow**:
  - Replace manual CSV username entry (`"Alice, Bob, Charlie"`) with click-to-reorder / drag cards + a **Randomize Order** button.
  - Add a **Copy Invite Link** button and support `/league?join=<uuid>` auto-fill/join links.
- [ ] **Navigation Polish**:
  - Highlight the active route tab cleanly in the sidebar/mobile nav.
- [ ] **Player Scouting Filters & Card Badges (`/players` & `/qualified`)**:
  - Add Region, Free Agent / Claimed, and Qualified filters on `/players`.
  - Make `/qualified` player cards clickable to open their `PlayerStatCard` timeline and highlight players owned on your team.
- [ ] **Multi-Event Month Switching (`/events`)**:
  - Allow the 13-month timeline dots to cycle through or list all events when a month has multiple tournaments (currently jumps to the first event in that month).

---

## 2. Future Features Roadmap

### Tier 1 — Headline Features

1. **Multi-League Support**
   - **Database**: Replace single-FK `managers.league_id` with `league_members (league_id, user_id, joined_at)` (`PRIMARY KEY (league_id, user_id)`); replace `private.my_league_id()` with `private.is_league_member(p_league_id uuid)`; update all game RPCs (`create_league`, `join_league`, `leave_league`, `kick_member`, `assign_draft_order`, `begin_draft`, `reset_draft`, `set_forfeit`, `create_team`, `pick_player`, `create_player_request`, `accept_trade_request`, `execute_pool_trade`) to take `p_league_id`. *(Note: `teams` already has `UNIQUE (league_id, team_owner)` and `BaseService.getMyTeam()` already scopes by `league_id`.)*
   - **App**: Add `GET /api/leagues`, an active-league switcher in the header/nav, and `?league_id=` support across `/league`, `/leaderboards`, `/trades`, `/events`, and `/players` ownership.
2. **Global Leaderboard, Season Hall of Fame & One-Click New Season Rollover**
   - **Global Leaderboard (`/globals`)**: Expand beyond `#1 Global Best Team` to rank the Top N global teams across all leagues plus the logged-in user's own global rank (`#X of Y` per team).
   - **Hall of Fame**: Add `public.hall_of_fame` archiving each completed season's `#1` global champion (`season`, `user_id`, `username`, `teamname`, `league_name`, `total_points`, `roster_snapshot`, `archived_at`), displayed on `/globals`.
   - **One-Click New Season Rollover (`web/admin`)**: Add a confirmation-gated **"Start New Season"** action in `web/admin` that saves the `#1` global winner to `hall_of_fame` (optionally archiving final league summaries if desired), resets/clears all old leagues, player tournament results, player points, and chat messages, and bumps `system_state.season`.

### Tier 2 — Core Gameplay, Stats & Utility Upgrades

3. **Richer Stats & Visual Breakdowns *(UI Overhaul Focus)***
   - Surface existing `score_history`, `team_players`, `trades`, and `global_stats` data more colorfully: per-event fantasy team score breakdowns, season-long league-race multi-line chart across leaguemates, tournament MVP / best weekend hauls, and team MVP / trade value gained.
4. **Pre-Draft Kick Member (Owner Control)**
   - Add owner-only `public.kick_member(p_league_id uuid, p_target_user_id uuid)` + `POST /api/league/kick`, allowed **only while `locked = false`** (removes member, deletes empty team if created, clears stale `draft_order`, logs to `league_history`).
5. **Trade Notes & Trade Email Notifications**
   - Optional short `note` (`<= 120` chars) on `trade_requests` (and optionally `trades`) for U2U offers.
   - Transactional emails on incoming/accepted/rejected trade offers with a simple opt-in/opt-out setting.
6. **Account Settings & In-App Password Reset (`/reset-password`)**
   - Add `/reset-password` route so `"Forgot password?"` links from `/login` complete end-to-end in-app, plus **Change Password** inside Settings while logged in *(no email changes and no username changes since chat logs key display names directly)*.

### Tier 3 — Low-Priority Draft Room QoL

7. **Live Draft Board & Anytime Pre-Completion Team Naming**
   - Show every leaguemate's picks live inside the draft screen on `/league`, and let managers name/rename their team anytime before `draft_complete = true`.

### Explicitly Out of Scope (Not Building)

- Global unique username index (`managers` uses `user_id` UUIDs for all keys)
- Configurable draft/roster sizes (rules stay fixed)
- U2U counter-offer shortcut UI
- Locking/blocking trades during live tournament weekends
- Capcom Cup qualification bonus points or character/sponsor tags
- Footer nav notification badges
- Changing username or email

---

## 3. Codebase Audit Fixes

### Database Snapshot & Security / Production Fixes
- [x] **Export live Supabase schema to git**: Exported tables, indexes, functions/RPCs, triggers, RLS policies, and the Edge Function into `supabase/` (`schema.sql`, `functions.sql`, `triggers.sql`, `rls.sql`, `functions/update-global-stats/index.ts`).
- [x] **Avatar uploads > 512 KB on Railway (`XLR-01` / `SEC-09`)**: Backend `MulterError` -> `413`/`400` and single-decode Sharp optimization done *(remaining Railway env var moved to Section 4)*.
- [x] **Avatar image proxy XSS hardening (`SEC-01`)**: Verified Supabase `avatars` bucket is locked to `image/webp` <= 200 KB, added RIFF/WEBP magic-byte validation, forced safe `Content-Type`, and added `X-Content-Type-Options: nosniff` + `Content-Security-Policy: default-src 'none'; sandbox` on `/api/images/*`.
- [x] **API proxy URL loopholes & special characters (`SEC-02` / `XLR-02`)**: Lowercase-normalized SvelteKit `/api/*` interceptors, blocked browser `/api/auth/refresh`, stripped `refresh_token`, enabled Express `case sensitive routing`, and removed double `decodeURIComponent` calls.
- [x] **Full Supabase session revocation on logout (`SEC-04`)**: Added upstream Supabase `/auth/v1/logout` revocation inside `POST /api/auth/logout`.
- [x] **Lock down `update-global-stats` GitHub Action (`SEC-05`)**: Hardened & deployed `update-global-stats` v4 requiring `x-cron-secret` and updated `.github/workflows/update-global-stats.yml` to use GitHub Secrets *(remaining secret setup moved to Section 4)*.

### Admin Tool (`web/admin`) Scoring Bugs
- [x] **Enforce tier cutoffs (`LOG-E-01`)**: Capped Tier 1/2/3 at Top 64 / 32 / 8 and dropped 0-point rows server-side on submit.
- [x] **Canonicalize player names server-side (`LOG-E-02`)**: Forced `submitScores` to resolve exact `players.name` casing before RPC insertion.
- [x] **Fix numeric player tag regex (`LOG-E-04`)**: Tightened rank-prefix stripping so tags like `"801 Strider"` aren't truncated.
- [x] **Renumber preview ranks/points on row deletion (`LOG-E-05`)**: Recalculates placements and points in `web/admin` whenever a preview row is removed.
- [x] **Tighten fuzzy matcher & CJK handling (`LOG-E-06`)**: Preserved Unicode/CJK characters in `normalizeName`, prevented short false positives (`"King"` -> `"Oil King"`), and prevented duplicate auto-claims across rows.
- [x] **Fix admin UI traps (`UX-08` / `LOG-E-07`)**: Added `preserveBanner` support so post-action reloads keep green success banners, and invalidated stale previews when switching events.

### User & Gameplay Bugs
- [x] **Fix `"Forgot Password?"` dead end (`UX-01` / `SEC-12`)**: Ignored client-supplied `redirect_to` on backend (derived server-side) and hid the broken button on `/login` until `/reset-password` (Section 2 #6) is built.
- [x] **Guard irreversible draft picks (`UX-02`)**: Added `ConfirmModal` confirmation and `busy` lock on draft `Pick`, and changed search `Enter` to select the top filtered player instead of drafting immediately.
- [x] **Smooth out auth/network blips (`LOG-C-04` / `LOG-C-05`)**: Added 20s JWT cache buffer, mapped `PGRST301` -> `401`, returned `503` on transient auth outages, and preserved cookies on transient refresh failures.
- [x] **Stop disguising backend errors as `"Not in a league"` (`LOG-C-03` / `UX-04`)**: Stopped swallowing real DB/auth errors in `/league`, `/trades`, `/leaderboards` routes & loaders and added Retry error UI.
- [x] **Key draft turns & league event scores by `user_id` (`LOG-C-02`)**: Added `next_pick_user_id` and switched `getLeagueEventScores()` to return `user_id`-keyed entries.
- [x] **Small UX/cache fixes (`UX-03` / `UX-05` / `UX-12` / `XLR-06`)**: Added Reload/Dismiss recovery buttons to `BlueScreen`, added error handling in `ExportLeagueModal.downloadPng()`, fixed draft turn chime after Pick #1, auto-refreshed `/trades` on window state change, and stopped caching `404` responses in `/api/images/*`.

### Quick Cleanups
- [x] Deleted accidental nested `web/web/` folder (`LOG-E-25`) and 11 unused `web/frontend/static/texts/*.txt` files (`UX-18`).
- [x] Fixed `PointsChart` March 1 cutoff (`LOG-E-22`, extended domain to April 1) and `WorldMap` (`UX-20`, added Mexico/Spain and mapped Singapore to `class="Malaysia"`).
- [x] Updated leftover desktop copy (`README.md` web version FAQ, `"up to 4 friends"`, `"Thank you for playing"`).

---

## 4. Pre-Launch Hardening & Repo Housekeeping

- [ ] **Configure `update-global-stats` Cron Secrets (`SEC-05`)**: Add `GLOBAL_STATS_CRON_SECRET` in Supabase Edge Function Secrets, and add `SUPABASE_ANON_KEY` + `GLOBAL_STATS_CRON_SECRET` in GitHub Repo Actions Secrets (see [supabase/README.md](../supabase/README.md)).
- [ ] **Set `BODY_SIZE_LIMIT=5M` on Railway (`XLR-01`)**: Add `BODY_SIZE_LIMIT=5M` to the Railway Frontend Service environment variables when deploying so avatars > 512 KB upload cleanly.
- [ ] **Move Hosting Notes (Section 5 below) into personal/internal docs** outside this public repository when ready.
- [ ] **API Rate Limiting**: Add `express-rate-limit` on `/api/auth/login`, `/api/auth/signup`, `/api/auth/forgot-password`, and `/api/auth/avatar`.
- [ ] **Server-Side Realtime Relay (Optional)**: Move browser WebSocket subscriptions in `realtimeListener.js` behind a backend SSE endpoint (`/api/league/stream`) so `access_token` stays strictly inside `httpOnly` cookies.
- [ ] **Static Asset Optimization (Optional)**: Convert static `frontend/static/players/*.jpg` portraits to lowercase `.webp` for faster mobile loads (or optionally move them to a public Supabase Storage `players` bucket if you want to upload new player photos from `npm run admin` without redeploying).
- [ ] **Full Live E2E Walkthrough**: Sign in locally and test the complete flow (`signup` -> `create/join league` -> `draft` -> `reset draft` -> `events` -> `U2P / U2U trades` -> `Export League PNG` -> `admin score submit` -> `forgot password`) before deploying.

---

## 5. Production Hosting Notes (Railway + Namecheap)

*(Move this section out to personal/internal docs later.)*

### Hosting on Railway (Step-by-Step)

Create **one Railway project** connected to your GitHub repo containing two services:

#### Service 1 — Backend (Private Internal Service)
1. **New Service → GitHub Repo** → select this repository.
2. **Settings → Root Directory**: `web/backend`
3. **Settings → Deploy → Start Command**: `npm start` (`node server.js`)
4. **Settings → Networking**: **Do NOT generate a public domain.** Leave it private so only Railway's internal network can reach it.
5. **Variables**:
   ```env
   PORT=3001
   SUPABASE_URL=https://idnmrntzyljrppeocbpa.supabase.co/
   SUPABASE_ANON_KEY=<your-supabase-anon-key>
   FRONTEND_ORIGIN=https://yourdomain.com
   ```
   *(Check Railway's Private Networking hostname under **Settings → Networking** — typically `<backend-service-name>.railway.internal`.)*
   *(With `web/backend` isolated, missing Storage images cleanly return `404` and the frontend `<img onerror>` loads local `/images/uni_placeholder.png` / `/images/event_placeholder.png` from `web/frontend`.)*

#### Service 2 — Frontend (Public Web Service)
1. **New Service → GitHub Repo** → select the same repository.
2. **Settings → Root Directory**: `web/frontend`
3. **Settings → Build → Build Command**: `npm run build`
4. **Settings → Deploy → Start Command**: `node build`
5. **Settings → Networking**: Click **Generate Domain** (for quick testing) and/or attach your custom domain.
6. **Variables**:
   ```env
   NODE_ENV=production
   ORIGIN=https://yourdomain.com
   BACKEND_URL=http://<backend-service-name>.railway.internal:3001
   BODY_SIZE_LIMIT=5M
   ```
   *(If `FRONTEND_ORIGIN` on the backend or `ORIGIN` on the frontend is set to a `*.up.railway.app` URL first while testing, update both to `https://yourdomain.com` once your domain is attached.)*

### Connecting Your Namecheap Domain
1. In Railway → **Frontend Service → Settings → Networking → Custom Domain**, enter your domain (e.g. `yourdomain.com` or `sf6.yourdomain.com`). Railway will display a target hostname (`xxxx.up.railway.app`) and optional TXT verification record.
2. In **Namecheap → Domain List → Manage → Advanced DNS**:
   - **Subdomain** (`sf6.yourdomain.com`): Type `CNAME Record` | Host `sf6` | Value `<railway-target>` | TTL Automatic
   - **Apex / Root Domain** (`yourdomain.com`): Type `ALIAS Record` | Host `@` | Value `<railway-target>` | TTL Automatic *(and optional `www` `CNAME`)*
   - Add the TXT verification record if Railway asks for it.
3. Once DNS propagates, Railway issues a free TLS/HTTPS certificate automatically.

### Production Gotchas & Alternatives
- **Set `ORIGIN` accurately on the Frontend**: `@sveltejs/adapter-node` relies on `ORIGIN=https://yourdomain.com` behind Railway's reverse proxy so `event.url.origin` matches the browser's `Origin` header — otherwise `POST` requests to `/api/*` fail the CSRF origin check (`403 Invalid origin`).
- **HTTPS is required when `NODE_ENV=production`**: `web/frontend/src/lib/server/session.js` sets `secure: true` on `httpOnly` session cookies in production. Over plain HTTP, browsers silently drop login cookies.
- **Supabase Free Tier pause**: Supabase pauses free projects after **7 days of zero activity** (unpause in one click in the Supabase dashboard during the off-season).
- **Keep `SUPABASE_SECRET_KEY` off public hosts**: Never add `SUPABASE_SECRET_KEY` to Railway; `web/admin` stays strictly local on your machine.
- **Alternatives**: Render Free Tier (sleeps after 15m inactivity), or a single VPS (`pm2` + Caddy auto-HTTPS on Hetzner / DigitalOcean / Oracle Free Tier).
