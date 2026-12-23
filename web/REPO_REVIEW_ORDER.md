# SF6 Fantasy League — Full Repo Review Order

> [!NOTE]
> Use this checklist alongside **[CHANGE_NOTES.md](./CHANGE_NOTES.md)**, **[TODO_NOTES.md](./TODO_NOTES.md)**, and **[FUTURE_FEATURES.md](./FUTURE_FEATURES.md)** to review the full codebase before building new features and overhauling the frontend.

All active web code lives inside `web/`. Reviewing in this order moves from high-level architecture → security & backend → SvelteKit server boundary → client plumbing → UI → local admin.

---

## 1. Docs & Tooling Config
Start here for the map of what changed vs. the legacy Python client and how formatting/linting/scripts work:

- [ ] [CHANGE_NOTES.md](./CHANGE_NOTES.md) — consolidated post-change architecture, Supabase security audit, bug fixes, and `systems-audit` improvements
- [ ] [TODO_NOTES.md](./TODO_NOTES.md) — open UI overhaul items and optional pre-launch hardening
- [ ] [FUTURE_FEATURES.md](./FUTURE_FEATURES.md) — finalized feature & QoL roadmap (multi-league, global leaderboard + Hall of Fame, stats, etc.)
- [ ] [HOSTING_NOTES.md](./HOSTING_NOTES.md) — *(separate deployment doc)* local Windows/macOS dev setup + Railway/Namecheap hosting
- [ ] [package.json](./package.json) — workspace scripts (`dev`, `lint`, `check`, `test:*`, `build`, `admin`)
- [ ] [eslint.config.js](./eslint.config.js) & [.prettierrc.js](./.prettierrc.js) — ESLint, `eslint-plugin-better-tailwindcss`, and Prettier config
- [ ] [scripts/dev.js](./scripts/dev.js) — cross-platform Windows/macOS runner for backend + frontend

---

## 2. Backend Infrastructure, Auth & Caching
Brand-new Express infrastructure that did not exist in PyQt6:

- [ ] [backend/server.js](./backend/server.js) — Express app, CORS, `/api/health`, route mounting, error handler
- [ ] [backend/db/supabaseClient.js](./backend/db/supabaseClient.js) — isolated per-request Supabase clients
- [ ] [backend/types.js](./backend/types.js) — shared backend JSDoc typedefs
- [ ] [backend/middleware/auth.js](./backend/middleware/auth.js) — Bearer JWT verification + 60s token cache + `BaseService` injection
- [ ] [backend/services/ttlCache.js](./backend/services/ttlCache.js) — shared in-memory TTL cache for public tables
- [ ] [backend/services/imageCacheService.js](./backend/services/imageCacheService.js) & [backend/routes/images.js](./backend/routes/images.js) — 24h TTL + ETag image cache and same-origin proxy

---

## 3. Backend Services, REST Routes & Tests
Core business logic ported from Python (with bug fixes, request memoization, and JSDoc types):

- **Services** (`web/backend/services/`)
  - [ ] [baseService.js](./backend/services/baseService.js) — query wrapper, request-scoped `getMyLeague`/`getMyTeam` memoization, `sharp` avatar compression
  - [ ] [authService.js](./backend/services/authService.js) & [signupService.js](./backend/services/signupService.js) — login, token refresh, signup validation
  - [ ] [leagueService.js](./backend/services/leagueService.js) — create/join/leave, draft order, begin draft, forfeit, feed & chat
  - [ ] [teamService.js](./backend/services/teamService.js) — team info, create team, snake draft `pickPlayer()`
  - [ ] [tradeService.js](./backend/services/tradeService.js) — trade windows, free-agent pool, U2U requests, pool & accept RPCs
  - [ ] [leaderboardService.js](./backend/services/leaderboardService.js) — league standings, pro player pool, global stats
  - [ ] [eventService.js](./backend/services/eventService.js) — events list, tournament standings, user/league scores, player timelines
- **REST Routes** (`web/backend/routes/`)
  - [ ] [auth.js](./backend/routes/auth.js), [system.js](./backend/routes/system.js), [league.js](./backend/routes/league.js), [team.js](./backend/routes/team.js), [trades.js](./backend/routes/trades.js), [leaderboard.js](./backend/routes/leaderboard.js), [events.js](./backend/routes/events.js)
- **Tests**
  - [ ] [backend/tests/services.test.js](./backend/tests/services.test.js) — service validation, snake draft, `TtlCache`, request memoization, Express guard tests

---

## 4. Frontend Server Boundary (SSR, Cookies & Proxy)
The security boundary keeping tokens in `httpOnly` cookies and hiding `BACKEND_URL` from browsers:

- [ ] [frontend/src/hooks.server.js](./frontend/src/hooks.server.js) — route auth guards & `/login` / `/home` redirects
- [ ] [frontend/src/lib/server/session.js](./frontend/src/lib/server/session.js) — `httpOnly` session cookies, local JWT `exp` check, refresh-token fallback
- [ ] [frontend/src/lib/server/api.js](./frontend/src/lib/server/api.js) — server-only `fetch` helpers to the Express backend
- [ ] [frontend/src/routes/api/[...path]/+server.js](./frontend/src/routes/api/%5B...path%5D/+server.js) — same-origin proxy (allowlist, path-traversal guard, `Origin` CSRF check, 401 refresh, multipart & binary streaming)

---

## 5. Frontend Client State, Realtime & Utilities
Shared browser-side state, WebSocket handling, audio, and formatters:

- [ ] [frontend/src/lib/types.js](./frontend/src/lib/types.js) — shared frontend JSDoc typedefs
- [ ] [frontend/src/lib/controllers/session.svelte.js](./frontend/src/lib/controllers/session.svelte.js) — Svelte 5 `$state` store for session, system banner, modals, and status bar
- [ ] [frontend/src/lib/controllers/apiClient.js](./frontend/src/lib/controllers/apiClient.js) — client `fetch` wrapper with JSON error parsing
- [ ] [frontend/src/lib/controllers/realtimeListener.js](./frontend/src/lib/controllers/realtimeListener.js) — Phoenix WebSocket for league history/chat + heartbeat/reconnect
- [ ] [frontend/src/lib/controllers/soundManager.js](./frontend/src/lib/controllers/soundManager.js) — BGM autoplay unlock & cloned SFX playback
- [ ] [frontend/src/lib/utils/misc.js](./frontend/src/lib/utils/misc.js) — `escapeHtml`, `formatLeagueMsg`, `applyRanks`, `highlightWorldSvg`, `fallbackImg`, URL helpers

---

## 6. Frontend Routes, Components & Styling
*(Save deep UI/UX changes here for your Frontend Overhaul pass.)*

- **Theme & Shell**
  - [ ] [frontend/src/app.css](./frontend/src/app.css) — Tailwind v4 `@theme` tokens, scrollbars, `.sf-input`, button classes
  - [ ] [frontend/src/routes/+layout.server.js](./frontend/src/routes/+layout.server.js) & [frontend/src/routes/+layout.svelte](./frontend/src/routes/+layout.svelte) — root session load, top loading bar, header/footer/modals
- **Components** (`web/frontend/src/lib/components/`)
  - [ ] Shell & Modals: `HeaderBar.svelte`, `FooterNav.svelte`, `SettingsModal.svelte`, `CreditsModal.svelte`, `HelpModal.svelte`, `ConfirmModal.svelte`, `BlueScreen.svelte`, `ExportLeagueModal.svelte`
  - [ ] Shared UI & Data Viz: `EmptyLogo.svelte`, `HoverImage.svelte`, `Spinner.svelte`, `PlayerStatCard.svelte`, `PointsChart.svelte`, `WorldMap.svelte`, `UtpCarousel.svelte`
- **Pages** (`web/frontend/src/routes/` — `+page.server.js` & `+page.svelte`)
  - [ ] Auth & Home: `login/`, `signup/`, `home/`
  - [ ] Core Fantasy Loop: `league/`, `trades/`, `leaderboards/`
  - [ ] Scouting & Schedule: `players/`, `globals/`, `events/`, `qualified/`

---

## 7. Local-Only Admin GUI
Standalone score-entry & event-creation tool (`127.0.0.1:3002`, **never deployed**):

- [ ] [admin/server.js](./admin/server.js) — loopback binding (`127.0.0.1`), Host/Origin checks, admin API endpoints
- [ ] [admin/lib/fuzzyMatcher.js](./admin/lib/fuzzyMatcher.js) — sponsor-tag stripping, placement parsing, Levenshtein matcher
- [ ] [admin/services/eventHandler.js](./admin/services/eventHandler.js), [admin/services/scoreHandler.js](./admin/services/scoreHandler.js), & [admin/services/adminToolsHandler.js](./admin/services/adminToolsHandler.js) — event creation, atomic score submission, player/window management & banner/season maintenance
- [ ] [admin/public/index.html](./admin/public/index.html) — local admin browser UI
- [ ] `web/admin/tests/` — fuzzy matcher & localhost/origin security unit tests
