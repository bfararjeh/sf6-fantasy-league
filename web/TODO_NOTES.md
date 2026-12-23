# SF6 Fantasy League — Remaining To-Do & Review Checklist

All open UI/UX items, optional pre-launch hardening tasks, and the upcoming feature planning list live here.

Related docs:
- **[CHANGE_NOTES.md](./CHANGE_NOTES.md)** — everything built, fixed, and hardened so far
- **[FUTURE_FEATURES.md](./FUTURE_FEATURES.md)** — finalized new feature & QoL roadmap
- **[REPO_REVIEW_ORDER.md](./REPO_REVIEW_ORDER.md)** — ordered 7-part codebase walkthrough checklist
- **[HOSTING_NOTES.md](./HOSTING_NOTES.md)** — local dev setup + Railway/Namecheap deployment steps

---

## 1. Before Starting New Features / UI Overhaul

- [ ] **Review Stacked PRs & 4 Reference Docs**:
  - [ ] [CHANGE_NOTES.md](./CHANGE_NOTES.md)
  - [ ] [TODO_NOTES.md](./TODO_NOTES.md) *(this file)*
  - [ ] [FUTURE_FEATURES.md](./FUTURE_FEATURES.md)
  - [ ] [REPO_REVIEW_ORDER.md](./REPO_REVIEW_ORDER.md)
  - *(Note: [HOSTING_NOTES.md](./HOSTING_NOTES.md) can be reviewed separately when ready to deploy.)*

---

## 2. Deferred UI / UX Overhaul Items

*(Intentionally held back so we don't redo styling twice before the frontend redesign.)*

- [ ] **Interactive Draft Order & Lobby Invite Flow**:
  - Replace manual CSV username entry (`"Alice, Bob, Charlie"`) with click-to-reorder / drag cards + a **Randomize Order** button.
  - Add a **Copy Invite Link** button and support `/league?join=<uuid>` auto-fill/join links.
  - Allow managers to name/create their team in the pre-draft lobby instead of waiting for their first draft pick.
- [ ] **Navigation & Status Polish (`FooterNav.svelte`)**:
  - Highlight the active route tab and surface live action badges (e.g., *"Your Pick!"* on `League` or incoming request count on `Trades`).
- [ ] **Player Scouting Filters & Card Badges (`/players` & `/qualified`)**:
  - Add Region, Free Agent / Claimed, and Qualified filters on `/players`.
  - Make `/qualified` player cards clickable to open their `PlayerStatCard` timeline and highlight players owned on your team.
- [ ] **Global Stats Depth (`/globals`)**:
  - Expand beyond `#1` Global Best Team to show a Top-10 global leaderboard + the logged-in user's own global rank.
- [ ] **Multi-Event Month Switching (`/events`)**:
  - Allow the 13-month timeline dots to cycle through or list all events when a month has multiple tournaments (currently jumps to the first event in that month).

---

## 3. Optional Pre-Launch Hardening (Before Public Hosting)

- [ ] **API Rate Limiting**: Add `express-rate-limit` on `/api/auth/login`, `/api/auth/signup`, `/api/auth/forgot-password`, and `/api/auth/avatar`.
- [ ] **Server-Side Realtime Relay (Optional)**: Move browser WebSocket subscriptions in `realtimeListener.js` behind a backend SSE endpoint (`/api/league/stream`) so `access_token` never leaves `httpOnly` cookies.
- [ ] **Static Asset Optimization (Optional)**: Convert static `frontend/static/players/*.jpg` portraits to `.webp` for faster mobile loads.
- [ ] **Full Live E2E Walkthrough**: Sign in locally and test the complete flow (`signup` -> `create/join league` -> `draft` -> `reset draft` -> `events` -> `U2P / U2U trades` -> `Export League PNG` -> `admin score submit` -> `forgot password`) before deploying to Railway + Namecheap.

---

## 4. Upcoming New Features (Finalized in `FUTURE_FEATURES.md`)

See **[FUTURE_FEATURES.md](./FUTURE_FEATURES.md)** for the full prioritized feature roadmap:
- **Headline**: Multi-league support (`league_members`) + full Global Leaderboard & Season Hall of Fame.
- **Core Upgrades**: Richer data visualizations, pre-draft Kick Member, U2U trade notes + email alerts, and `/reset-password` + in-app password change.
- **Low-Priority QoL**: Live Draft Board & anytime pre-completion team naming.
