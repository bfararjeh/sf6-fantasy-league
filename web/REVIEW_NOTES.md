# SF6 Fantasy League — Web Rewrite Review Notes

This document separates all **new / non-1:1 code**, **bug fixes**, and **mobile responsive additions** created for the SvelteKit + Node.js + Tailwind CSS rewrite so you can review them independently from the direct Python-to-JS ports.

For your upcoming database, RLS, and RPC audit, see **[SUPABASE_AUDIT_NOTES.md](./SUPABASE_AUDIT_NOTES.md)**. For system design, draft/trade edge cases, and user-workflow improvements, see **[SYSTEM_DESIGN_NOTES.md](./SYSTEM_DESIGN_NOTES.md)**. For local Windows/macOS setup and Railway + Namecheap hosting, see **[HOSTING_NOTES.md](./HOSTING_NOTES.md)**. For the 7-part full-repo walkthrough checklist, see **[REPO_REVIEW_ORDER.md](./REPO_REVIEW_ORDER.md)**.

---

## 1. New Web Infrastructure (Did Not Exist in PyQt6)

Because a browser cannot safely talk directly to a stateful desktop singleton or store tokens on disk (`AppData`), a two-tier web layer was introduced:

- **Express API Server & Routing**
  - `web/backend/server.js` — Express app entry point, CORS configuration, `/api/health`, route mounting, and centralized JSON error handler (`{ error: err.message }`).
  - `web/backend/routes/auth.js` — HTTP endpoints for `/login`, `/signup`, `/refresh`, `/me`, and `multer` memory-buffered multipart `/avatar` upload.
  - `web/backend/routes/system.js` — `/api/system/state` endpoint performing the `CLIENT_VERSION = "2.0.0"` semver comparison server-side.
  - `web/backend/routes/league.js`, `team.js`, `leaderboard.js`, `events.js`, `trades.js` — REST wrappers around the ported services, including bundled `GET /api/league` and `GET /api/trades` endpoints to minimize round trips.
- **Per-Request Supabase Client & Auth Middleware**
  - `web/backend/db/supabaseClient.js` — Creates isolated per-request clients (`persistSession: false`, `autoRefreshToken: false`) with optional `Authorization: Bearer <token>` headers so concurrent users never share or leak sessions.
  - `web/backend/middleware/auth.js` — Validates the incoming Bearer JWT via `supabase.auth.getUser(accessToken)` and attaches `req.baseService`.
- **Backend Image Cache & Same-Origin Proxy**
  - `web/backend/services/imageCacheService.js` — In-memory 24-hour TTL + ETag revalidation cache (capped at `MAX_CACHE_ENTRIES = 200` with oldest-entry eviction) replacing Python's local disk `ImageCache`, with static placeholder fallbacks (`uni_placeholder.png`, `event_placeholder.png`).
  - `web/backend/routes/images.js` — Streams Supabase `avatars` and `events` images via `/api/images/avatars/:userId` and `/api/images/events/:filename`.
- **SvelteKit SSR Bridge & `httpOnly` Cookie Auth**
  - `web/frontend/src/lib/server/api.js` — Server-only `fetch` helpers communicating with `BACKEND_URL` (mirrors `svelte-todo`'s `database.js` pattern).
  - `web/frontend/src/lib/server/session.js` — Manages `httpOnly`, `sameSite: "lax"` session cookies (`sf6_access_token`, `sf6_refresh_token`, `sf6_user_id`, `sf6_username`), automatically refreshes expired access tokens, and resolves `user_id`/`username` from the verified `/api/auth/me` response rather than trusting cookie strings.
  - `web/frontend/src/hooks.server.js` — Populates `event.locals.session` on page requests and enforces auth redirects (`/login`, `/signup` <-> `/home`).
  - `web/frontend/src/routes/api/[...path]/+server.js` — Same-origin proxy with route-prefix allowlisting, path-traversal rejection, `Origin` CSRF validation on `POST`/`DELETE`, cookie-backed Bearer tokens, transparent 401 token refresh, multipart upload forwarding, and binary image streaming.
- **Reactive Client Store & API Helper**
  - `web/frontend/src/lib/controllers/session.svelte.js` — Svelte 5 rune store (`$state`) replacing Python's static `Session` attributes and `set_status` timer.
  - `web/frontend/src/lib/controllers/apiClient.js` — Lightweight `fetch` wrapper parsing `{ error }` JSON failures.

---

## 2. Bug Fixes & Platform Divergences (Compared to Python)

- **Supabase JS v2 `.from()` vs Python `.table()`** (`web/backend/services/*.js`):
  - Fixed all query builder calls across all 7 backend services from Python's `.table(...)` to Supabase JS v2's `.from(...)` (the cause of `this.supabase.table is not a function`).
- **Case-Sensitive Flag Image URLs** (`web/frontend/src/lib/utils/misc.js`):
  - All files in `static/icons/flags/` are lowercase (`united states.png`), while database `region` values are Title Case (`"United States"`). `getFlagUrl()` lowercases `region` so HTTP requests don't 404 on case-sensitive servers.
- **SVG `world.svg` `viewbox` Normalization & Caching** (`web/frontend/src/lib/utils/misc.js`, `web/frontend/src/lib/components/WorldMap.svelte`):
  - `world.svg` ships with lowercase `viewbox` and fixed `2000x857` dimensions. `highlightWorldSvg()` normalizes `viewBox` and sets `width="100%"` / `height="100%"` while applying `fill:#f24949` to matching paths; `WorldMap.svelte` caches the fetched SVG string at module level.
- **Export League Canvas CORS Avoidance** (`web/frontend/src/lib/components/ExportLeagueModal.svelte` + `web/backend/routes/images.js`):
  - Drawing external Supabase Storage avatar URLs directly onto `<canvas>` for PNG download would taint the canvas (`SecurityError`). Avatars are served through same-origin `/api/images/avatars/:userId`.
- **JS-Side Pool Filtering for Names with Spaces** (`web/backend/services/tradeService.js`):
  - `getPoolPlayers()` filters out claimed player names in JavaScript rather than passing names containing spaces (e.g., `"Big Bird"`) into PostgREST `.not('name', 'in', ...)`.
- **Server-Derived Chat Sender & Receiver UUID Validation** (`web/backend/routes/league.js`, `web/backend/services/tradeService.js`):
  - `POST /api/league/chat` always resolves `sender` from `req.baseService.getMyUsername()` instead of trusting `req.body.username`, and `createPlayerRequest()` validates UUID syntax before querying `.or(...)`.
- **Per-User Chat Cooldown** (`web/backend/services/leagueService.js`):
  - Replaced Python's process-global `_last_chat_sent` float with a per-user `Map` (`_lastChatSentByUser`), and checked message character regex before updating the cooldown timestamp.
- **XSS Escaping on League Feed & Chat** (`web/frontend/src/lib/utils/misc.js`):
  - `formatLeagueMsg()` and `league/+page.svelte` pass all raw message/username/sender strings through `escapeHtml()` before injecting colored `<span>` tags for `{@html}` rendering.
- **Realtime WebSocket Heartbeat & Auto-Reconnect** (`web/frontend/src/lib/controllers/realtimeListener.js`):
  - Added Phoenix `heartbeat` messages every 30s and a 3s reconnect loop so browser WebSockets stay alive on idle league pages, with clean `stop()` teardown inside Svelte `$effect`.
- **Browser Autoplay Unlock for BGM** (`web/frontend/src/lib/controllers/soundManager.js`):
  - Browsers block unmuted `<audio>` autoplay on load; `SoundManager` catches rejected `.play()` promises and starts BGM on the first `pointerdown` or `keydown` event, while cloning sound effects so rapid clicks never clip.

---

## 3. Mobile Responsive Additions (`web/frontend/src/`)

Added on top of the desktop layout without changing `>= 1024px` (`1200x800`) appearance:

- **Dynamic Viewport & Chrome** (`+layout.svelte`, `HeaderBar.svelte`, `FooterNav.svelte`): `h-dvh` root, compact mobile header buttons/banner truncation, and truncated `11px` mobile nav labels so all 5 tabs fit down to `375px`.
- **Responsive Modals** (`CreditsModal.svelte`, `HelpModal.svelte`, `ExportLeagueModal.svelte`): Stacked mobile credits cards, responsive help diagrams, and horizontally scrollable export preview.
- **Responsive Media & Charts** (`HoverImage.svelte`, `PointsChart.svelte`, `PlayerStatCard.svelte`, `UtpCarousel.svelte`): `aspect-square` + `loading="lazy"` images, `xMidYMid meet` SVG chart scaling, 2-column mobile stat bar, and `3`/`5`/`7` responsive carousel slots with `touch-pan-y`.
- **View-Specific Mobile Layouts**:
  - `league/+page.svelte`: Mobile `Info` toggle button (`md:hidden`) for the pre-draft sidebar, `56px` mobile roster slots, and horizontal scrollable post-draft portrait strip across the top on `< md`.
  - `events/+page.svelte`: Percentage-based carousel slide animation (`translateX(%)`) and horizontally scrollable 13-month timeline.
  - `trades/+page.svelte`: Horizontally scrollable trade history tables and scaled request tiles.

---

## 4. Backend Test Suite

- `web/backend/tests/services.test.js` — Node built-in test runner (`node --test`) covering `SignupService`, `LeagueService`, `TeamService` snake draft logic, `BaseService.assignAvatar` (`sharp` 1:1 rejection + WebP `< 200KB` compression), Express `/api/health` + `/api/league` 401 guard, and `getSupabaseClient().from` SDK shape check.
