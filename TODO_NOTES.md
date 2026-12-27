# SF6 Fantasy League - Remaining Cleanup & Hosting Notes

Everything genuinely still open before production launch lives here. Completed UI overhaul pages, API call optimizations, mock fixture removals, and trade email removal have been pruned. For local setup commands, see **[README.md](README.md)**.

---

## 1. Remaining App Items

- [ ] **Clean Up Header Banner Messages**: Review and tidy up the flavour banner quotes in `web/frontend/src/lib/data/texts.js` (`BANNER_FLAVOUR`).
- [ ] **Clean Up Players List**: Review and tidy the pro players list in the database and matching portraits.
- [ ] **Clean Up Legacy `system_state` Columns**: Drop unused `.exe`-era columns (`blocking`, `warning_message`, `version`, `min_version`) from `public.system_state` and remove any remaining unused references in `web/backend`, `web/admin`, and `web/frontend` (`session.svelte.js` / `types.js`).
- [ ] **Update README**: Refresh `README.md` for the web app launch (features, screenshots, setup, and links).

---

## 2. Pre-Launch Hardening & Dashboard Configs

- [ ] **Configure `update-global-stats` Cron Secrets (`SEC-05`)**: Generate one random secret string for `GLOBAL_STATS_CRON_SECRET` and save that same value in **both** Supabase Edge Function Secrets and GitHub Repo Actions Secrets (alongside `SUPABASE_ANON_KEY`) so GitHub Actions can authenticate to the Edge Function (see [supabase/README.md](supabase/README.md)).
- [ ] **Auth Emails (Custom SMTP)**: In **Supabase Dashboard -> Authentication -> SMTP Settings**, plug in a custom SMTP provider (e.g. Resend SMTP once your domain is verified) so signups and password reset emails aren't capped at Supabase's 2-email/hour default.
- [ ] **Configure Supabase Recovery Redirect URL**: In **Supabase Dashboard -> Authentication -> URL Configuration**, add `<your-domain>/reset-password` (and `http://localhost:5173/reset-password` for local testing) to Allowed Redirect URLs so password recovery links land cleanly on `/reset-password`.
- [ ] **Set `BODY_SIZE_LIMIT=5M` on Railway (`XLR-01`)**: Add `BODY_SIZE_LIMIT=5M` to the Railway Frontend Service environment variables when deploying so avatars > 512 KB upload cleanly.
- [ ] **Move Hosting Notes (Section 3 below) into personal/internal docs** outside this public repository when ready.
- [ ] **Server-Side Realtime Relay (Optional)**: Move browser WebSocket subscriptions in `realtimeListener.js` behind a backend SSE endpoint (`/api/league/stream`) so `access_token` stays strictly inside `httpOnly` cookies.
- [ ] **Static Asset Optimization (Optional)**: Convert static `frontend/static/players/*.jpg` portraits to lowercase `.webp` for faster mobile loads (or optionally move them to a public Supabase Storage `players` bucket if you want to upload new player photos from `npm run admin` without redeploying).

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
