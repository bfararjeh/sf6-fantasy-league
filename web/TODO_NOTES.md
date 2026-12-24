# SF6 Fantasy League — To-Do, Future Features & Hosting Notes

Everything remaining before/during the UI overhaul and production launch lives in this doc. For local setup commands, see **[README.md](../README.md)**.

---

## 1. Deferred UI / UX Overhaul Items

*(Intentionally held back so we don't redo styling twice before your frontend redesign.)*

- [ ] **Interactive Draft Order & Lobby Invite Flow**:
  - Replace manual CSV username entry (`"Alice, Bob, Charlie"`) with click-to-reorder / drag cards + a **Randomize Order** button.
  - Add a **Copy Invite Link** button and support `/league?join=<uuid>` auto-fill/join links.
- [ ] **Navigation Polish (`FooterNav.svelte`)**:
  - Highlight the active route tab cleanly in the navigation bar.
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

## 3. Pre-Launch Hardening & Repo Housekeeping

- [ ] **Move Hosting Notes (Section 4 below) into personal/internal docs** outside this public repository when ready.
- [ ] **API Rate Limiting**: Add `express-rate-limit` on `/api/auth/login`, `/api/auth/signup`, `/api/auth/forgot-password`, and `/api/auth/avatar`.
- [ ] **Server-Side Realtime Relay (Optional)**: Move browser WebSocket subscriptions in `realtimeListener.js` behind a backend SSE endpoint (`/api/league/stream`) so `access_token` stays strictly inside `httpOnly` cookies.
- [ ] **Static Asset Optimization (Optional)**: Convert static `frontend/static/players/*.jpg` portraits to `.webp` for faster mobile loads.
- [ ] **Full Live E2E Walkthrough**: Sign in locally and test the complete flow (`signup` -> `create/join league` -> `draft` -> `reset draft` -> `events` -> `U2P / U2U trades` -> `Export League PNG` -> `admin score submit` -> `forgot password`) before deploying.

---

## 4. Production Hosting Notes (Railway + Namecheap)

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
