# SF6 Fantasy League — Remaining UI Overhaul, Hardening & Hosting Notes

Everything genuinely still open before/during the UI overhaul and production launch lives here. Completed audit fixes and implemented backend/database features have been pruned. For local setup commands, see **[README.md](README.md)**.

---

## 1. Upcoming UI / UX Overhaul Items

*(Target branch for the frontend redesign stacked on top of `features`.)*

- [ ] **App Shell & 5-Hub Redesign**:
  - Replace the bottom footer with a **collapsible left sidebar** (collapses cleanly on mobile) and tighten content max-width (`~1024px–1120px` centered).
  - Slim down the top header banner (keep the flavour quotes + announcement banner, just smaller).
  - Consolidate the 11 routes into **5 clean hubs**: **Dashboard** (overview of most important info), **League** (all league/team/draft/standings/trades/chat), **Events** (schedule + qualified), **Players**, and **Global** (all global stats, global leaderboard, & Hall of Fame).
- [ ] **Richer Stats Visualizations (Backend Ready)**:
  - Wire up `GET /api/leaderboard/stats` (already implemented) to render a **season-long cumulative league-race multi-line chart**, **tournament MVP badges**, **team MVP cards**, and **trade value timelines**.
- [ ] **Multi-Event Month Switching (`/events`)**:
  - Allow the 13-month timeline dots to cycle through or list all events when a month has multiple tournaments (currently jumps to the first event in that month).
- [ ] **Interactive Draft Order & Lobby Invite Flow**:
  - Replace manual CSV username entry (`"Alice, Bob, Charlie"`) with click-to-reorder / drag cards + a **Randomize Order** button.
  - Add a **Copy Invite Link** button and support `/league?join=<uuid>` auto-fill/join links.
- [ ] **Navigation Polish**:
  - Highlight the active route tab cleanly in the sidebar/mobile nav.
- [ ] **Player Scouting Filters & Card Badges (`/players` & `/qualified`)**:
  - Add Region, Free Agent / Claimed, and Qualified filters on `/players`.
  - Make `/qualified` player cards clickable to open their `PlayerStatCard` timeline and highlight players owned on your team.
- [ ] **Clean Up Header Banner Messages**: Review and tidy up the flavour banner quotes in `web/frontend/src/lib/data/texts.js` (`BANNER_FLAVOUR`).
- [ ] **Dynamic / Responsive Mobile Sizing (Page by Page)**:
  - Tune responsive sizing across the app (including HeaderBar text/icon scaling and each page's mobile layout) once desktop views are finalized.

---

## 2. Pre-Launch Hardening & Dashboard Configs

- [ ] **Configure `update-global-stats` Cron Secrets (`SEC-05`)**: Generate one random secret string for `GLOBAL_STATS_CRON_SECRET` and save that same value in **both** Supabase Edge Function Secrets and GitHub Repo Actions Secrets (alongside `SUPABASE_ANON_KEY`) so GitHub Actions can authenticate to the Edge Function (see [supabase/README.md](supabase/README.md)).
- [ ] **Emails (Auth SMTP & Trade Alerts)**:
  - **Auth emails (Custom SMTP)**: In **Supabase Dashboard → Authentication → SMTP Settings**, plug in a custom SMTP provider (e.g. Resend SMTP once your domain is verified) so signups and password reset emails aren't capped at Supabase's 2-email/hour default.
  - **Trade Email Alerts (`send-trade-email`)**: Settings toggle has been removed for now. Decide whether to keep or remove trade email alerts given free-tier limits/scalability, design how the alert emails should look, configure `RESEND_API_KEY` (and optional `TRADE_EMAIL_FROM`) in **Supabase Dashboard → Edge Functions → Secrets**, test end-to-end, and re-wire the Settings toggle if kept (currently safely skips sending if `RESEND_API_KEY` is unset).
- [ ] **Configure Supabase Recovery Redirect URL**: In **Supabase Dashboard → Authentication → URL Configuration**, add `<your-domain>/reset-password` (and `http://localhost:5173/reset-password` for local testing) to Allowed Redirect URLs so password recovery links land cleanly on `/reset-password`.
- [ ] **Set `BODY_SIZE_LIMIT=5M` on Railway (`XLR-01`)**: Add `BODY_SIZE_LIMIT=5M` to the Railway Frontend Service environment variables when deploying so avatars > 512 KB upload cleanly.
- [ ] **Move Hosting Notes (Section 3 below) into personal/internal docs** outside this public repository when ready.
- [ ] **Server-Side Realtime Relay (Optional)**: Move browser WebSocket subscriptions in `realtimeListener.js` behind a backend SSE endpoint (`/api/league/stream`) so `access_token` stays strictly inside `httpOnly` cookies.
- [ ] **Static Asset Optimization (Optional)**: Convert static `frontend/static/players/*.jpg` portraits to lowercase `.webp` for faster mobile loads (or optionally move them to a public Supabase Storage `players` bucket if you want to upload new player photos from `npm run admin` without redeploying).
- [ ] **Full Live E2E Walkthrough**: Sign in locally and test the complete flow (`signup` -> multi-league `create/join` & switcher -> pre-draft `kick` & anytime team rename -> live `draft board` -> `reset draft` -> `events` -> `U2P / U2U trades` with notes -> `Export League PNG` -> `/globals` leaderboard & HoF -> `admin score submit` -> `new season rollover` -> `forgot/reset/change password`) before deploying.

---

## 3. Production Hosting Notes (Railway + Namecheap)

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
