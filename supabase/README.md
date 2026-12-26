# Supabase Schema & Functions Export

Live snapshot of the Supabase database, RLS policies, triggers, storage buckets, and Edge Functions for **SF6 Fantasy League** (project ref `idnmrntzyljrppeocbpa`).

## Files

- [schema.sql](file:///Users/aj/wb/src/github.com/bfararjeh/sf6-fantasy-league-web/supabase/schema.sql) — `private` schema, all 18 `public` tables, primary/foreign/unique constraints, secondary indexes, and `storage.buckets` configuration.
- [functions.sql](file:///Users/aj/wb/src/github.com/bfararjeh/sf6-fantasy-league-web/supabase/functions.sql) — `private.*` RLS helper functions and all `public.*` RPCs, scoring jobs, and trigger functions.
- [triggers.sql](file:///Users/aj/wb/src/github.com/bfararjeh/sf6-fantasy-league-web/supabase/triggers.sql) — Triggers on `auth.users` and `public.*` tables.
- [rls.sql](file:///Users/aj/wb/src/github.com/bfararjeh/sf6-fantasy-league-web/supabase/rls.sql) — Row-Level Security enablement and all policies across `public`, `storage.objects`, and `realtime.messages`.
- [functions/update-global-stats/index.ts](file:///Users/aj/wb/src/github.com/bfararjeh/sf6-fantasy-league-web/supabase/functions/update-global-stats/index.ts) — Edge Function that runs `compute_global_stats()` when called with a valid `x-cron-secret`.
- [functions/send-trade-email/index.ts](file:///Users/aj/wb/src/github.com/bfararjeh/sf6-fantasy-league-web/supabase/functions/send-trade-email/index.ts) — Edge Function sending trade request/accept/reject notifications via Resend when opted in.

## Applied Migrations (`supabase_migrations`)

- `20261223125313` — `phase1a_private_helpers_and_functions`
- `20261223125416` — `phase1b_public_rls_and_indexes`
- `20261223125427` — `phase1c_realtime_and_storage_rls`
- `20261223125631` — `phase2_atomic_game_rpcs_and_write_lockdown`
- `20261223133839` — `phase3_auth_user_signup_trigger`
- `20261223144507` — `phase4a_scoring_constraints_and_stats`
- `20261223144707` — `phase4b_validation_relaxation_and_draft_reset`
- `20261223145313` — `phase4c_drop_duplicate_team_players_index`
- `phase5a_multi_league_schema_and_rls` — `league_members` join table, RLS helpers, trade `note` & `trade_email_opt_in`
- `phase5b_multi_league_and_gameplay_rpcs` — Multi-league RPCs, `kick_member`, `rename_team`, `set_trade_email_opt_in`
- `phase5c_global_leaderboard_hof_new_season` — `hall_of_fame`, `get_global_leaderboard`, `top_teams`, `start_new_season()`
- `phase5d_revoke_trigger_fn_execute` — Lock down trigger function execution
- `phase5e_audit_fixes` — `submit_event_scores(uuid, jsonb, boolean)`, `app.skip_event_banner`/`app.skip_leave_history` guards, manager advisory locks on trade caps, strip `league_id` from `top_teams`, `leagues_pick_turn_fkey ON DELETE SET NULL`, `pick_turn = NULL` on draft complete
- `phase5f_redteam_fixes` — Lock `leagues FOR UPDATE` before membership checks in `create_team`/`leave_league`, `teams_league_member_fkey`, `trg_force_league_chat_created_at`, advisory lock + unique pending index on `trade_requests`
- `phase5g_wipe_events_on_new_season` — Delete all rows from `public.events` inside `start_new_season()`

## Edge Function Secret Setup

1. **`update-global-stats`**: Verifies both Supabase's gateway JWT (`verify_jwt: true`) and an `x-cron-secret` header matching `GLOBAL_STATS_CRON_SECRET`:
   - In **Supabase Dashboard → Edge Functions → Secrets**, add `GLOBAL_STATS_CRON_SECRET`.
   - In **GitHub Repository → Settings → Secrets and variables → Actions**, add `SUPABASE_ANON_KEY` and `GLOBAL_STATS_CRON_SECRET`.
2. **`send-trade-email`**: Optional Resend transactional trade alerts:
   - In **Supabase Dashboard → Edge Functions → Secrets**, add `RESEND_API_KEY` (and optional `TRADE_EMAIL_FROM`, `TRADE_EMAIL_SECRET` if enforced). Without `RESEND_API_KEY`, it safely skips sending with `{ sent: false, skipped: "unconfigured" }`.
