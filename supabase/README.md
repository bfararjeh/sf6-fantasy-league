# Supabase Schema & Functions Export

Live snapshot of the Supabase database, RLS policies, triggers, storage buckets, and Edge Functions for **SF6 Fantasy League** (project ref `idnmrntzyljrppeocbpa`).

## Files

- [schema.sql](file:///Users/aj/wb/src/github.com/bfararjeh/sf6-fantasy-league-web/supabase/schema.sql) — `private` schema, all 16 `public` tables, primary/foreign/unique constraints, secondary indexes, and `storage.buckets` configuration.
- [functions.sql](file:///Users/aj/wb/src/github.com/bfararjeh/sf6-fantasy-league-web/supabase/functions.sql) — `private.*` RLS helper functions and all `public.*` RPCs, scoring jobs, and trigger functions.
- [triggers.sql](file:///Users/aj/wb/src/github.com/bfararjeh/sf6-fantasy-league-web/supabase/triggers.sql) — Triggers on `auth.users` and `public.*` tables.
- [rls.sql](file:///Users/aj/wb/src/github.com/bfararjeh/sf6-fantasy-league-web/supabase/rls.sql) — Row-Level Security enablement and all policies across `public`, `storage.objects`, and `realtime.messages`.
- [functions/update-global-stats/index.ts](file:///Users/aj/wb/src/github.com/bfararjeh/sf6-fantasy-league-web/supabase/functions/update-global-stats/index.ts) — Edge Function that runs `compute_global_stats()` when called with a valid `x-cron-secret`.

## Applied Migrations (`supabase_migrations`)

- `20261223125313` — `phase1a_private_helpers_and_functions`
- `20261223125416` — `phase1b_public_rls_and_indexes`
- `20261223125427` — `phase1c_realtime_and_storage_rls`
- `20261223125631` — `phase2_atomic_game_rpcs_and_write_lockdown`
- `20261223133839` — `phase3_auth_user_signup_trigger`
- `20261223144507` — `phase4a_scoring_constraints_and_stats`
- `20261223144707` — `phase4b_validation_relaxation_and_draft_reset`
- `20261223145313` — `phase4c_drop_duplicate_team_players_index`

## Edge Function Secret Setup

`update-global-stats` verifies both Supabase's gateway JWT (`verify_jwt: true`) and an `x-cron-secret` header matching `GLOBAL_STATS_CRON_SECRET`:

1. In **Supabase Dashboard → Edge Functions → Secrets**, add `GLOBAL_STATS_CRON_SECRET`.
2. In **GitHub Repository → Settings → Secrets and variables → Actions**, add:
   - `SUPABASE_ANON_KEY`
   - `GLOBAL_STATS_CRON_SECRET` (same secret value)
