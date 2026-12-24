# SF6 Fantasy League — Local Setup & Production Hosting Notes

This guide covers running the web app locally on **Windows & macOS** and deploying it to **Railway** with a **Namecheap** custom domain and **Supabase**.

Related docs:
- [CHANGE_NOTES.md](./CHANGE_NOTES.md) — consolidated web rewrite, Supabase audit, bug fixes, and robustness pass
- [TODO_NOTES.md](./TODO_NOTES.md) — remaining UI overhaul and pre-launch hardening checklist
- [FUTURE_FEATURES.md](./FUTURE_FEATURES.md) — finalized feature & QoL roadmap
- [REPO_REVIEW_ORDER.md](./REPO_REVIEW_ORDER.md) — 7-part full codebase review checklist

---

## 1. Architecture Overview

| Service | Location | Role | Exposure |
| --- | --- | --- | --- |
| **Frontend (SvelteKit)** | `web/frontend` (`@sveltejs/adapter-node`) | Renders UI, SSR, `httpOnly` cookie session management, and `/api/*` proxy to `BACKEND_URL` | **Public** (domain + HTTPS) |
| **Backend (Express)** | `web/backend` | Talks to Supabase, processes `sharp` avatars, caches proxied Storage images | **Private** (internal network / loopback only) |
| **Local Admin Tool** | `web/admin` | 1-for-1 fuzzy score matcher & event creator (`127.0.0.1:3002`) | **Never deploy** — keep local on your Mac/Windows machine |

Because the browser only ever communicates with `web/frontend`, users never connect directly to the backend or touch `SUPABASE_SECRET_KEY`.

---

## 2. Running Locally (Windows & macOS)

### First-Time Install
From inside `web/`:
```bash
npm --prefix backend install
npm --prefix frontend install
npm --prefix admin install   # optional, only needed for the local admin GUI
```

### Start Both Backend & Frontend Together
From inside `web/`:
```bash
npm run dev
```
This runs `node scripts/dev.js`, which starts both `web/backend` (`http://localhost:3001`) and `web/frontend` (`http://localhost:5173`) cross-platform on both Windows (`npm.cmd`) and macOS/Linux (`npm`).

### Start the Local Admin GUI (Separate Tool)
1. Copy `web/admin/.env.example` to `web/admin/.env` (or keep `.env` in repo root) and fill in `SUPABASE_URL` and `SUPABASE_SECRET_KEY`.
2. From inside `web/`:
   ```bash
   npm run admin
   ```
3. Open `http://127.0.0.1:3002` in your browser.

### Tests, Typecheck & Production Build
From inside `web/`:
```bash
npm run test:backend   # backend unit + API guard tests
npm run test:admin     # admin fuzzy matcher + localhost security tests
npm run check          # svelte-kit sync && svelte-check
npm run build          # production build to web/frontend/build
```

---

## 3. Hosting on Railway (Step-by-Step)

Create **one Railway project** connected to your GitHub repo (`web-app` branch, or `main` once merged) containing two services:

### Service 1 — Backend (Private Internal Service)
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

> [!NOTE]
> With Root Directory set to `web/backend`, `ImageCacheService`'s local fallback path (`../../frontend/static/images`) won't be inside the backend container. Missing avatars/event images simply return `404` from `/api/images/...`, and the frontend's `<img onerror>` fallback automatically loads `/images/uni_placeholder.png` and `/images/event_placeholder.png` directly from `web/frontend`.

### Service 2 — Frontend (Public Web Service)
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

---

## 4. Connecting Your Namecheap Domain

1. In Railway → **Frontend Service → Settings → Networking → Custom Domain**, enter your domain (e.g. `yourdomain.com` or `sf6.yourdomain.com`). Railway will display a target hostname (e.g. `xxxx.up.railway.app`) and optional TXT verification record.
2. In **Namecheap → Domain List → Manage → Advanced DNS**:
   - **Subdomain** (e.g. `sf6.yourdomain.com`):
     - Type: `CNAME Record` | Host: `sf6` | Value: `<railway-target>` | TTL: Automatic
   - **Apex / Root Domain** (`yourdomain.com`):
     - Type: `ALIAS Record` | Host: `@` | Value: `<railway-target>` | TTL: Automatic
     - Optional `www`: Type `CNAME Record` | Host: `www` | Value: `<railway-target>`
   - Add the TXT verification record if Railway asks for it.
3. Once DNS propagates (usually a few minutes), Railway issues a free TLS/HTTPS certificate automatically.

---

## 5. Production Gotchas & Alternatives

### Important Checklist
- **Set `ORIGIN` accurately on the Frontend**: `@sveltejs/adapter-node` relies on `ORIGIN=https://yourdomain.com` behind Railway's reverse proxy so `event.url.origin` matches the browser's `Origin` header — otherwise `POST` requests to `/api/*` fail the CSRF origin check (`403 Invalid origin`).
- **HTTPS is required when `NODE_ENV=production`**: `web/frontend/src/lib/server/session.js` sets `secure: true` on `httpOnly` session cookies in production. Over plain HTTP, browsers silently drop the login cookies.
- **Supabase Free Tier pause**: Supabase pauses free projects after **7 days of zero activity** (you can unpause in one click in the Supabase dashboard during the off-season).
- **Keep `SUPABASE_SECRET_KEY` off public hosts**: Never add `SUPABASE_SECRET_KEY` to Railway environment variables; `web/admin` stays strictly on your personal PC/Mac.

### Alternative Hosts (If You Ever Switch)
- **Render (Free tier — \$0/mo)**: Same 2-service setup (`web/backend` Private Service or Web Service + `web/frontend` Web Service) with auto-HTTPS, **but** free services sleep after 15 minutes of inactivity (~30–50s wake-up delay).
- **Single VPS (Hetzner / DigitalOcean ~\$4–5/mo or Oracle Cloud Free Tier)**: Run `web/backend` (`127.0.0.1:3001`) and `web/frontend/build` (`127.0.0.1:3000`) under `pm2` on one box, with **Caddy** reverse-proxying your Namecheap domain over automatic HTTPS.
