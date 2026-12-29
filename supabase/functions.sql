-- SF6 Fantasy League — Supabase Functions & RPCs Snapshot (project: idnmrntzyljrppeocbpa)

-- ---------------------------------------------------------------------------
-- Private RLS Helper Functions
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION private.is_league_member(p_league_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.league_members lm
    WHERE lm.league_id = p_league_id
      AND lm.user_id = (SELECT auth.uid())
  );
$function$;

CREATE OR REPLACE FUNCTION private.shares_league_with(p_other_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.league_members lm1
    JOIN public.league_members lm2 ON lm1.league_id = lm2.league_id
    WHERE lm1.user_id = (SELECT auth.uid())
      AND lm2.user_id = p_other_user_id
  );
$function$;

CREATE OR REPLACE FUNCTION private.my_manager_name()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT m.manager_name
  FROM public.managers m
  WHERE m.user_id = (SELECT auth.uid())
  LIMIT 1;
$function$;

-- ---------------------------------------------------------------------------
-- Public Functions & RPCs
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.accept_trade_request(p_request_id uuid, p_receiver_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid               uuid := (SELECT auth.uid());
  v_request           public.trade_requests%ROWTYPE;
  v_draft_complete    boolean;
  v_window_active     boolean;
  v_initiator_count   int;
  v_receiver_count    int;
  v_initiator_team    uuid;
  v_receiver_team     uuid;
  v_first_player    text;
  v_second_player   text;
  v_first_mgr       uuid;
  v_second_mgr      uuid;
  v_lock_key_1      bigint;
  v_lock_key_2      bigint;
  v_mgr_lock_1      bigint;
  v_mgr_lock_2      bigint;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF p_receiver_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'You are not the receiver of this trade request.';
  END IF;

  SELECT * INTO v_request
  FROM public.trade_requests
  WHERE request_id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Trade request not found.';
  END IF;

  IF v_request.receiver_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'You are not the receiver of this trade request.';
  END IF;

  SELECT l.draft_complete INTO v_draft_complete
  FROM public.leagues l
  WHERE l.league_id = v_request.league_id;

  IF COALESCE(v_draft_complete, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'Cannot trade until your league draft is complete.';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.trade_windows tw
    WHERE tw.id = v_request.trade_window_id
      AND tw.start_date <= now()
      AND tw.end_date >= now()
  ) INTO v_window_active;

  IF NOT v_window_active THEN
    RAISE EXCEPTION 'This trade request is from a trade window that is no longer active.';
  END IF;

  v_first_mgr := LEAST(v_request.initiator_id, v_request.receiver_id);
  v_second_mgr := GREATEST(v_request.initiator_id, v_request.receiver_id);
  v_mgr_lock_1 := (hashtext(v_request.league_id::text || '|mgr|' || v_first_mgr::text))::bigint;
  v_mgr_lock_2 := (hashtext(v_request.league_id::text || '|mgr|' || v_second_mgr::text))::bigint;

  PERFORM pg_advisory_xact_lock(v_mgr_lock_1);
  IF v_mgr_lock_2 <> v_mgr_lock_1 THEN
    PERFORM pg_advisory_xact_lock(v_mgr_lock_2);
  END IF;

  v_first_player := LEAST(v_request.initiator_player, v_request.receiver_player);
  v_second_player := GREATEST(v_request.initiator_player, v_request.receiver_player);
  v_lock_key_1 := (hashtext(v_request.league_id::text || '|' || v_first_player))::bigint;
  v_lock_key_2 := (hashtext(v_request.league_id::text || '|' || v_second_player))::bigint;

  PERFORM pg_advisory_xact_lock(v_lock_key_1);
  IF v_lock_key_2 <> v_lock_key_1 THEN
    PERFORM pg_advisory_xact_lock(v_lock_key_2);
  END IF;

  SELECT COUNT(*) INTO v_initiator_count
  FROM public.trades
  WHERE league_id = v_request.league_id
    AND trade_window_id = v_request.trade_window_id
    AND (initiator_id = v_request.initiator_id OR receiver_id = v_request.initiator_id);

  IF v_initiator_count >= 2 THEN
    RAISE EXCEPTION 'The trade initiator has reached their trade limit for this window.';
  END IF;

  SELECT COUNT(*) INTO v_receiver_count
  FROM public.trades
  WHERE league_id = v_request.league_id
    AND trade_window_id = v_request.trade_window_id
    AND (initiator_id = v_request.receiver_id OR receiver_id = v_request.receiver_id);

  IF v_receiver_count >= 2 THEN
    RAISE EXCEPTION 'You have reached your trade limit for this window.';
  END IF;

  SELECT team_id INTO v_initiator_team
  FROM public.teams
  WHERE league_id = v_request.league_id
    AND team_owner = v_request.initiator_id;

  IF v_initiator_team IS NULL THEN
    RAISE EXCEPTION 'No team found for the initiator in this league.';
  END IF;

  SELECT team_id INTO v_receiver_team
  FROM public.teams
  WHERE league_id = v_request.league_id
    AND team_owner = v_request.receiver_id;

  IF v_receiver_team IS NULL THEN
    RAISE EXCEPTION 'No team found for the receiver in this league.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.team_players
    WHERE team_id = v_initiator_team
      AND player_name = v_request.initiator_player
      AND left_at IS NULL
    FOR UPDATE
  ) THEN
    RAISE EXCEPTION 'Initiator no longer owns player %.', v_request.initiator_player;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.team_players
    WHERE team_id = v_receiver_team
      AND player_name = v_request.receiver_player
      AND left_at IS NULL
    FOR UPDATE
  ) THEN
    RAISE EXCEPTION 'You no longer own player %.', v_request.receiver_player;
  END IF;

  UPDATE public.team_players
  SET left_at = NOW()
  WHERE team_id = v_initiator_team
    AND player_name = v_request.initiator_player
    AND left_at IS NULL;

  UPDATE public.team_players
  SET left_at = NOW()
  WHERE team_id = v_receiver_team
    AND player_name = v_request.receiver_player
    AND left_at IS NULL;

  INSERT INTO public.team_players (team_id, player_name, joined_at, league_id)
  VALUES (v_initiator_team, v_request.receiver_player, NOW(), v_request.league_id);

  INSERT INTO public.team_players (team_id, player_name, joined_at, league_id)
  VALUES (v_receiver_team, v_request.initiator_player, NOW(), v_request.league_id);

  INSERT INTO public.trades (
    league_id, initiator_id, receiver_id,
    initiator_player, receiver_player,
    trade_window_id, completed_at, note
  )
  VALUES (
    v_request.league_id, v_request.initiator_id, v_request.receiver_id,
    v_request.initiator_player, v_request.receiver_player,
    v_request.trade_window_id, NOW(), v_request.note
  );

  DELETE FROM public.trade_requests
  WHERE league_id = v_request.league_id
    AND (
      initiator_player IN (v_request.initiator_player, v_request.receiver_player)
      OR receiver_player IN (v_request.initiator_player, v_request.receiver_player)
    );

  IF (v_initiator_count + 1) >= 2 THEN
    DELETE FROM public.trade_requests
    WHERE league_id = v_request.league_id
      AND trade_window_id = v_request.trade_window_id
      AND (initiator_id = v_request.initiator_id OR receiver_id = v_request.initiator_id);
  END IF;

  IF (v_receiver_count + 1) >= 2 THEN
    DELETE FROM public.trade_requests
    WHERE league_id = v_request.league_id
      AND trade_window_id = v_request.trade_window_id
      AND (initiator_id = v_request.receiver_id OR receiver_id = v_request.receiver_id);
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.append_league_history(_league_id uuid, _message text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  insert into public.league_history (id, league_id, message, created_at)
  values (gen_random_uuid(), _league_id, _message, now());
end;
$function$;

CREATE OR REPLACE FUNCTION public.assign_draft_order(p_league_id uuid, p_ordered_usernames text[])
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid          uuid := (SELECT auth.uid());
  v_owner        uuid;
  v_locked       boolean;
  v_member_count int;
  v_draft_order  uuid[] := ARRAY[]::uuid[];
  v_name         text;
  v_matched_uid  uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF p_league_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.league_members lm
    WHERE lm.league_id = p_league_id AND lm.user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'You are not currently in this league.';
  END IF;

  SELECT l.league_owner, l.locked
  INTO v_owner, v_locked
  FROM public.leagues l
  WHERE l.league_id = p_league_id
  FOR UPDATE;

  IF v_owner IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'Only the league owner can set draft order.';
  END IF;

  IF v_locked THEN
    RAISE EXCEPTION 'Cannot modify draft order once the draft has begun.';
  END IF;

  SELECT COUNT(*) INTO v_member_count
  FROM public.league_members lm
  WHERE lm.league_id = p_league_id;

  IF p_ordered_usernames IS NULL OR COALESCE(array_length(p_ordered_usernames, 1), 0) <> v_member_count THEN
    RAISE EXCEPTION 'Draft order list must consist of all managers in the league.';
  END IF;

  FOREACH v_name IN ARRAY p_ordered_usernames
  LOOP
    SELECT lm.user_id INTO v_matched_uid
    FROM public.league_members lm
    JOIN public.managers m ON m.user_id = lm.user_id
    WHERE lm.league_id = p_league_id
      AND lower(m.manager_name) = lower(trim(v_name))
      AND NOT (lm.user_id = ANY(v_draft_order))
    ORDER BY lm.user_id
    LIMIT 1;

    IF v_matched_uid IS NULL THEN
      RAISE EXCEPTION 'Invalid username in draft list: %', v_name;
    END IF;

    v_draft_order := array_append(v_draft_order, v_matched_uid);
  END LOOP;

  UPDATE public.leagues
  SET draft_order = to_jsonb(v_draft_order),
      pick_turn = v_draft_order[1]
  WHERE league_id = p_league_id
    AND league_owner = v_uid;

  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.begin_draft(p_league_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid          uuid := (SELECT auth.uid());
  v_owner        uuid;
  v_locked       boolean;
  v_draft_order  jsonb;
  v_member_count int;
  v_distinct_ord int;
  v_has_mismatch boolean;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF p_league_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.league_members lm
    WHERE lm.league_id = p_league_id AND lm.user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'You are not currently in this league.';
  END IF;

  SELECT l.league_owner, l.locked, l.draft_order
  INTO v_owner, v_locked, v_draft_order
  FROM public.leagues l
  WHERE l.league_id = p_league_id
  FOR UPDATE;

  IF v_owner IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'Only the league owner can begin the draft.';
  END IF;

  IF v_locked THEN
    RAISE EXCEPTION 'The draft has already begun!';
  END IF;

  IF v_draft_order IS NULL THEN
    RAISE EXCEPTION 'Draft order must be set before beginning the draft.';
  END IF;

  SELECT COUNT(*) INTO v_member_count
  FROM public.league_members lm
  WHERE lm.league_id = p_league_id;

  IF v_member_count < 2 THEN
    RAISE EXCEPTION 'A league must have at least 2 managers to begin the draft.';
  END IF;

  SELECT COUNT(DISTINCT elem::uuid) INTO v_distinct_ord
  FROM jsonb_array_elements_text(v_draft_order) AS elem;

  SELECT EXISTS (
    SELECT 1
    FROM public.league_members lm
    WHERE lm.league_id = p_league_id
      AND NOT EXISTS (
        SELECT 1
        FROM jsonb_array_elements_text(v_draft_order) AS e
        WHERE e::uuid = lm.user_id
      )
  ) INTO v_has_mismatch;

  IF jsonb_array_length(v_draft_order) <> v_member_count
     OR v_distinct_ord <> v_member_count
     OR v_has_mismatch THEN
    RAISE EXCEPTION 'The draft order must be updated before beginning the draft!';
  END IF;

  UPDATE public.leagues
  SET locked = true
  WHERE league_id = p_league_id
    AND league_owner = v_uid;

  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.compute_global_stats()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_run_at                timestamptz := date_trunc('hour', now());
  v_managers_count        int;
  v_leagues_count         int;
  v_unique_players_picked int;
  v_trades_count          int;
  v_best_scoring_team     jsonb;
  v_top_teams             jsonb;
  v_players_by_region     jsonb;
  v_most_picked           jsonb;
  v_least_picked          jsonb;
  v_tier_whore            jsonb;
  v_metadata              jsonb;
BEGIN
  SELECT COUNT(*) INTO v_managers_count FROM public.managers;
  SELECT COUNT(*) INTO v_leagues_count FROM public.leagues;
  SELECT COUNT(DISTINCT player_name) INTO v_unique_players_picked
  FROM public.team_players
  WHERE left_at IS NULL;
  SELECT COUNT(*) INTO v_trades_count FROM public.trades;

  SELECT COALESCE((
    SELECT to_jsonb(trow)
    FROM (
      SELECT
        m.user_id AS user_id,
        m.manager_name AS username,
        t.team_name AS teamname,
        l.league_name AS league_name,
        COALESCE(SUM(tp.points), 0) AS total_points
      FROM public.teams t
      LEFT JOIN public.leagues l ON l.league_id = t.league_id
      LEFT JOIN public.team_players tp ON tp.team_id = t.team_id
      LEFT JOIN public.managers m ON m.user_id = t.team_owner
      GROUP BY m.user_id, m.manager_name, t.team_name, l.league_name, t.team_id, t.team_owner, t.created_at
      ORDER BY total_points DESC, t.created_at ASC
      LIMIT 1
    ) trow
  ), '{}'::jsonb) INTO v_best_scoring_team;

  WITH ranked AS (
    SELECT
      RANK() OVER (ORDER BY COALESCE(SUM(tp.points), 0) DESC) AS rank,
      t.team_id,
      l.league_name,
      m.user_id,
      m.manager_name AS username,
      t.team_name AS teamname,
      COALESCE(SUM(tp.points), 0) AS total_points,
      t.created_at
    FROM public.teams t
    LEFT JOIN public.leagues l ON l.league_id = t.league_id
    LEFT JOIN public.team_players tp ON tp.team_id = t.team_id
    LEFT JOIN public.managers m ON m.user_id = t.team_owner
    GROUP BY t.team_id, l.league_name, m.user_id, m.manager_name, t.team_name, t.created_at
    ORDER BY total_points DESC, t.created_at ASC, t.team_name ASC
    LIMIT 50
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'rank', rank,
        'team_id', team_id,
        'league_name', league_name,
        'user_id', user_id,
        'username', username,
        'teamname', teamname,
        'total_points', total_points
      )
      ORDER BY rank ASC, created_at ASC, teamname ASC
    ),
    '[]'::jsonb
  ) INTO v_top_teams
  FROM ranked;

  SELECT COALESCE(jsonb_agg(row_to_json(pb) ORDER BY pb.player_count DESC), '[]'::jsonb)
    INTO v_players_by_region
  FROM (
    SELECT region,
      COUNT(*) AS player_count,
      COALESCE(SUM(cum_points), 0) AS total_points,
      COALESCE(AVG(cum_points), 0) AS avg_points
    FROM public.players
    GROUP BY region
  ) pb;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'player_name', player_name,
        'pick_count', pick_count
      )
      ORDER BY pick_count DESC, player_name ASC
    ),
    '[]'::jsonb
  )
  INTO v_most_picked
  FROM (
    SELECT player_name, COUNT(*) AS pick_count
    FROM public.team_players
    WHERE left_at IS NULL
    GROUP BY player_name
    ORDER BY COUNT(*) DESC, player_name ASC
    LIMIT 5
  ) s;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'player_name', player_name,
        'pick_count', pick_count
      )
      ORDER BY pick_count ASC, player_name ASC
    ),
    '[]'::jsonb
  )
  INTO v_least_picked
  FROM (
    SELECT player_name, COUNT(*) AS pick_count
    FROM public.team_players
    WHERE left_at IS NULL
    GROUP BY player_name
    HAVING COUNT(*) > 0
    ORDER BY COUNT(*) ASC, player_name ASC
    LIMIT 5
  ) s;

  v_tier_whore := (
    WITH top_players AS (
      SELECT name FROM public.players ORDER BY cum_points DESC LIMIT 20
    ), team_top_count AS (
      SELECT tp.team_id, COUNT(*) AS top_count
      FROM public.team_players tp
      JOIN top_players p ON tp.player_name = p.name
      WHERE tp.left_at IS NULL
      GROUP BY tp.team_id
    )
    SELECT jsonb_build_object(
      'count', COUNT(*) FILTER (WHERE COALESCE(tt.top_count, 0) >= 3)
    )
    FROM public.teams t
    LEFT JOIN team_top_count tt ON tt.team_id = t.team_id
  );

  v_metadata := jsonb_build_object('source', 'compute_global_stats', 'generated_at', now());

  INSERT INTO public.global_stats (
    run_at,
    managers_count, leagues_count, unique_players_picked, trades_count,
    best_scoring_team, top_teams, players_by_region, most_picked_players, least_picked_players,
    tier_whore, metadata
  )
  VALUES (
    v_run_at,
    v_managers_count, v_leagues_count, v_unique_players_picked, v_trades_count,
    v_best_scoring_team, v_top_teams, v_players_by_region, v_most_picked, v_least_picked,
    v_tier_whore, v_metadata
  )
  ON CONFLICT (run_at) DO UPDATE
  SET
    managers_count = EXCLUDED.managers_count,
    leagues_count = EXCLUDED.leagues_count,
    unique_players_picked = EXCLUDED.unique_players_picked,
    trades_count = EXCLUDED.trades_count,
    best_scoring_team = EXCLUDED.best_scoring_team,
    top_teams = EXCLUDED.top_teams,
    players_by_region = EXCLUDED.players_by_region,
    most_picked_players = EXCLUDED.most_picked_players,
    least_picked_players = EXCLUDED.least_picked_players,
    tier_whore = EXCLUDED.tier_whore,
    metadata = EXCLUDED.metadata;
END;
$function$;

CREATE OR REPLACE FUNCTION public.create_league(p_league_name text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid       uuid := (SELECT auth.uid());
  v_phase     text;
  v_league_id uuid;
  v_name      text := trim(COALESCE(p_league_name, ''));
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT COALESCE(ss.phase, 'active') INTO v_phase
  FROM public.system_state ss
  ORDER BY ss.updated_at DESC
  LIMIT 1;

  IF COALESCE(v_phase, 'active') = 'post_season' THEN
    RAISE EXCEPTION 'You cannot create a league during the post-season.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.managers m WHERE m.user_id = v_uid) THEN
    RAISE EXCEPTION 'Manager profile not found.';
  END IF;

  IF char_length(v_name) < 4 OR char_length(v_name) > 24 THEN
    RAISE EXCEPTION 'League name must be between 4 and 24 characters.';
  END IF;

  IF v_name !~ '^[A-Za-z0-9_'' -]+$' THEN
    RAISE EXCEPTION 'League name must only include letters, numbers, spaces, hyphens, underscores, and apostrophes.';
  END IF;

  INSERT INTO public.leagues (league_name, league_owner, locked)
  VALUES (v_name, v_uid, false)
  RETURNING league_id INTO v_league_id;

  PERFORM set_config('app.skip_join_history', 'true', true);
  INSERT INTO public.league_members (league_id, user_id)
  VALUES (v_league_id, v_uid);

  RETURN v_league_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.create_player_request(p_league_id uuid, p_receiver_id uuid, p_initiator_player text, p_receiver_player text, p_note text DEFAULT NULL::text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid            uuid := (SELECT auth.uid());
  v_window_id      int;
  v_draft_complete boolean;
  v_initiator_team uuid;
  v_receiver_team  uuid;
  v_init_trades    int;
  v_rec_trades     int;
  v_open_outgoing  int;
  v_note           text := NULLIF(trim(COALESCE(p_note, '')), '');
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF p_league_id IS NULL OR p_receiver_id IS NULL THEN
    RAISE EXCEPTION 'Invalid league or user ID.';
  END IF;

  IF p_receiver_id = v_uid THEN
    RAISE EXCEPTION 'You cannot trade with yourself.';
  END IF;

  IF v_note IS NOT NULL THEN
    IF char_length(v_note) > 120 THEN
      RAISE EXCEPTION 'Trade note must be 120 characters or less.';
    END IF;
    IF v_note ~ '[<>]' THEN
      RAISE EXCEPTION 'Trade note contains unsupported characters.';
    END IF;
  END IF;

  SELECT tw.id INTO v_window_id
  FROM public.trade_windows tw
  WHERE tw.start_date <= now()
    AND tw.end_date >= now()
  ORDER BY tw.start_date ASC
  LIMIT 1;

  IF v_window_id IS NULL THEN
    RAISE EXCEPTION 'You are not in an active trade window!';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.league_members lm
    WHERE lm.league_id = p_league_id AND lm.user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'You are not a member of this league.';
  END IF;

  SELECT l.draft_complete INTO v_draft_complete
  FROM public.leagues l
  WHERE l.league_id = p_league_id;

  IF COALESCE(v_draft_complete, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'Cannot trade until your league draft is complete.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.league_members lm
    WHERE lm.league_id = p_league_id AND lm.user_id = p_receiver_id
  ) THEN
    RAISE EXCEPTION 'Receiver is not in this league!';
  END IF;

  SELECT t.team_id INTO v_initiator_team
  FROM public.teams t
  WHERE t.league_id = p_league_id AND t.team_owner = v_uid;

  IF v_initiator_team IS NULL THEN
    RAISE EXCEPTION 'You do not have a team!';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.team_players tp
    WHERE tp.team_id = v_initiator_team
      AND tp.player_name = p_initiator_player
      AND tp.left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'You do not own %!', p_initiator_player;
  END IF;

  SELECT t.team_id INTO v_receiver_team
  FROM public.teams t
  WHERE t.league_id = p_league_id AND t.team_owner = p_receiver_id;

  IF v_receiver_team IS NULL THEN
    RAISE EXCEPTION 'Receiver does not have a team!';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.team_players tp
    WHERE tp.team_id = v_receiver_team
      AND tp.player_name = p_receiver_player
      AND tp.left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Receiver does not own %!', p_receiver_player;
  END IF;

  PERFORM pg_advisory_xact_lock((hashtext(p_league_id::text || '|req|' || v_uid::text))::bigint);

  SELECT COUNT(*) INTO v_init_trades
  FROM public.trades tr
  WHERE tr.league_id = p_league_id
    AND tr.trade_window_id = v_window_id
    AND (tr.initiator_id = v_uid OR tr.receiver_id = v_uid);

  IF v_init_trades >= 2 THEN
    RAISE EXCEPTION 'You have reached the trade limit for this window.';
  END IF;

  SELECT COUNT(*) INTO v_rec_trades
  FROM public.trades tr
  WHERE tr.league_id = p_league_id
    AND tr.trade_window_id = v_window_id
    AND (tr.initiator_id = p_receiver_id OR tr.receiver_id = p_receiver_id);

  IF v_rec_trades >= 2 THEN
    RAISE EXCEPTION 'Receiver has reached the trade limit for this window.';
  END IF;

  SELECT COUNT(*) INTO v_open_outgoing
  FROM public.trade_requests r
  WHERE r.league_id = p_league_id
    AND r.trade_window_id = v_window_id
    AND r.initiator_id = v_uid;

  IF v_open_outgoing >= 10 THEN
    RAISE EXCEPTION 'You have too many pending outgoing trade requests (max 10).';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.trade_requests r
    WHERE r.league_id = p_league_id
      AND r.trade_window_id = v_window_id
      AND r.initiator_id = v_uid
      AND r.receiver_id = p_receiver_id
      AND r.initiator_player = p_initiator_player
      AND r.receiver_player = p_receiver_player
  ) THEN
    RAISE EXCEPTION 'You already have an identical pending trade request.';
  END IF;

  INSERT INTO public.trade_requests (
    initiator_id, receiver_id, league_id,
    initiator_player, receiver_player, trade_window_id, note
  )
  VALUES (
    v_uid, p_receiver_id, p_league_id,
    p_initiator_player, p_receiver_player, v_window_id, v_note
  );

  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.create_team(p_league_id uuid, p_team_name text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid            uuid := (SELECT auth.uid());
  v_draft_complete boolean;
  v_team_id        uuid;
  v_name           text := trim(COALESCE(p_team_name, ''));
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF p_league_id IS NULL THEN
    RAISE EXCEPTION 'You are not in this league!';
  END IF;

  SELECT l.draft_complete INTO v_draft_complete
  FROM public.leagues l
  WHERE l.league_id = p_league_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'You are not in this league!';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.league_members lm
    WHERE lm.league_id = p_league_id AND lm.user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'You are not in this league!';
  END IF;

  IF COALESCE(v_draft_complete, false) IS TRUE THEN
    RAISE EXCEPTION 'Cannot create a team after the draft is complete.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.teams t
    WHERE t.league_id = p_league_id AND t.team_owner = v_uid
  ) THEN
    RAISE EXCEPTION 'You already have a team!';
  END IF;

  IF char_length(v_name) < 4 OR char_length(v_name) > 24 THEN
    RAISE EXCEPTION 'Team name must be between 4 and 24 characters.';
  END IF;

  IF v_name !~ '^[A-Za-z0-9_'' -]+$' THEN
    RAISE EXCEPTION 'Team name must only include letters, numbers, spaces, hyphens, underscores, and apostrophes.';
  END IF;

  INSERT INTO public.teams (league_id, team_owner, team_name)
  VALUES (p_league_id, v_uid, v_name)
  RETURNING team_id INTO v_team_id;

  RETURN v_team_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.draft_event_to_history()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _owner_name text;
  _draft_complete boolean;
begin
  -- If this team's league draft is already complete, don't write draft history
  select l.draft_complete
    into _draft_complete
  from public.leagues l
  where l.league_id = NEW.league_id
  limit 1;

  IF COALESCE(_draft_complete, false) = true THEN
    RETURN NEW;
  END IF;

  -- Resolve owner display name from team_owner -> managers
  select m.manager_name
    into _owner_name
  from public.teams t
  join public.managers m
    on m.user_id = t.team_owner
  where t.team_id = NEW.team_id
  limit 1;

  perform public.append_league_history(
    NEW.league_id,
    '|1' || coalesce(_owner_name, '[unknown owner]') || ' has drafted |2[' || NEW.player_name || ']!'
  );

  return NEW;
end;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_team_player_limit()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_catalog'
AS $function$
BEGIN
  -- ensure a stable search_path for any unqualified names (already using public-qualified names)
  PERFORM set_config('search_path', 'public, pg_catalog', false);

  -- count active players for the target team; active = left_at IS NULL
  PERFORM 1 FROM public.team_players tp
  WHERE tp.team_id = NEW.team_id
    AND tp.left_at IS NULL
    -- exclude the row being updated (for UPDATE where roster_id unchanged)
    AND (TG_OP = 'INSERT' OR tp.roster_id <> COALESCE(OLD.roster_id, NULL));

  -- get current count
  IF (TG_OP = 'INSERT') THEN
    -- count rows; use subquery to get exact count
    -- if there are already 5 or more active players, reject
    IF ( (SELECT count(*) FROM public.team_players tp2 WHERE tp2.team_id = NEW.team_id AND tp2.left_at IS NULL) >= 5 ) THEN
      RAISE EXCEPTION 'Team % already has maximum number of active players (5)', NEW.team_id;
    END IF;
  ELSIF (TG_OP = 'UPDATE') THEN
    -- If team_id didn't change, and left_at didn't change to non-null, allow
    IF (NEW.team_id = OLD.team_id) THEN
      -- If player is being re-activated (left_at changed from non-null to null), ensure limit
      IF (OLD.left_at IS NOT NULL AND NEW.left_at IS NULL) THEN
        IF ( (SELECT count(*) FROM public.team_players tp3 WHERE tp3.team_id = NEW.team_id AND tp3.left_at IS NULL) >= 5 ) THEN
          RAISE EXCEPTION 'Team % already has maximum number of active players (5)', NEW.team_id;
        END IF;
      END IF;
      RETURN NEW;
    ELSE
      -- team_id changed: ensure destination team has space
      IF ( (SELECT count(*) FROM public.team_players tp4 WHERE tp4.team_id = NEW.team_id AND tp4.left_at IS NULL) >= 5 ) THEN
        RAISE EXCEPTION 'Team % already has maximum number of active players (5)', NEW.team_id;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.execute_pool_trade(p_initiator_id uuid, p_league_id uuid, p_window_id integer, p_give_player text, p_receive_player text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid            uuid := (SELECT auth.uid());
  v_draft_complete boolean;
  v_window_active   boolean;
  v_trade_count     int;
  v_team_id         uuid;
  v_is_claimed      boolean;
  v_first_player   text;
  v_second_player  text;
  v_mgr_lock       bigint;
  v_lock_key_1     bigint;
  v_lock_key_2     bigint;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF p_initiator_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'Cannot execute a pool trade on behalf of another user.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.league_members lm
    WHERE lm.league_id = p_league_id AND lm.user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'You are not a member of this league.';
  END IF;

  SELECT l.draft_complete INTO v_draft_complete
  FROM public.leagues l
  WHERE l.league_id = p_league_id;

  IF COALESCE(v_draft_complete, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'Cannot trade until your league draft is complete.';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.trade_windows tw
    WHERE tw.id = p_window_id
      AND tw.start_date <= now()
      AND tw.end_date >= now()
  ) INTO v_window_active;

  IF NOT v_window_active THEN
    RAISE EXCEPTION 'There is no active trade window for the supplied window ID.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.players p WHERE p.name = p_receive_player) THEN
    RAISE EXCEPTION 'Requested player % does not exist.', p_receive_player;
  END IF;

  IF p_give_player = p_receive_player THEN
    RAISE EXCEPTION 'Cannot trade a player for themselves.';
  END IF;

  v_mgr_lock := (hashtext(p_league_id::text || '|mgr|' || v_uid::text))::bigint;
  PERFORM pg_advisory_xact_lock(v_mgr_lock);

  v_first_player := LEAST(p_give_player, p_receive_player);
  v_second_player := GREATEST(p_give_player, p_receive_player);
  v_lock_key_1 := (hashtext(p_league_id::text || '|' || v_first_player))::bigint;
  v_lock_key_2 := (hashtext(p_league_id::text || '|' || v_second_player))::bigint;

  PERFORM pg_advisory_xact_lock(v_lock_key_1);
  IF v_lock_key_2 <> v_lock_key_1 THEN
    PERFORM pg_advisory_xact_lock(v_lock_key_2);
  END IF;

  SELECT COUNT(*) INTO v_trade_count
  FROM public.trades t
  WHERE t.league_id = p_league_id
    AND t.trade_window_id = p_window_id
    AND (t.initiator_id = v_uid OR t.receiver_id = v_uid);

  IF v_trade_count >= 2 THEN
    RAISE EXCEPTION 'Trade limit reached for this window.';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.team_players
    WHERE league_id = p_league_id
      AND player_name = p_receive_player
      AND left_at IS NULL
  ) INTO v_is_claimed;

  IF v_is_claimed THEN
    RAISE EXCEPTION 'Player % is already claimed in this league.', p_receive_player;
  END IF;

  SELECT team_id INTO v_team_id
  FROM public.teams
  WHERE league_id = p_league_id
    AND team_owner = v_uid;

  IF v_team_id IS NULL THEN
    RAISE EXCEPTION 'No team found for this user in this league.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.team_players
    WHERE team_id = v_team_id
      AND player_name = p_give_player
      AND left_at IS NULL
    FOR UPDATE
  ) THEN
    RAISE EXCEPTION 'Player % is not on your team.', p_give_player;
  END IF;

  UPDATE public.team_players
  SET left_at = NOW()
  WHERE team_id = v_team_id
    AND player_name = p_give_player
    AND left_at IS NULL;

  INSERT INTO public.team_players (team_id, player_name, joined_at, league_id)
  VALUES (v_team_id, p_receive_player, NOW(), p_league_id);

  INSERT INTO public.trades (
    league_id, initiator_id, initiator_player,
    receiver_player, trade_window_id, completed_at
  )
  VALUES (
    p_league_id, v_uid, p_give_player,
    p_receive_player, p_window_id, NOW()
  );

  DELETE FROM public.trade_requests
  WHERE league_id = p_league_id
    AND (
      initiator_player IN (p_give_player, p_receive_player)
      OR receiver_player IN (p_give_player, p_receive_player)
    );

  IF (v_trade_count + 1) >= 2 THEN
    DELETE FROM public.trade_requests
    WHERE league_id = p_league_id
      AND trade_window_id = p_window_id
      AND (initiator_id = v_uid OR receiver_id = v_uid);
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.handle_league_history_broadcast_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  -- Only on INSERT into league_history
  PERFORM realtime.broadcast_changes(
    'league:' || NEW.league_id::text || ':history',
    'INSERT',
    'INSERT',
    TG_TABLE_NAME,
    TG_TABLE_SCHEMA,
    NEW,
    null
  );

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_name text := trim(COALESCE(NEW.raw_user_meta_data->>'manager_name', ''));
BEGIN
  IF v_name = '' THEN
    RETURN NEW;
  END IF;

  IF char_length(v_name) < 2 OR char_length(v_name) > 16 THEN
    RAISE EXCEPTION 'Username must be between 2 and 16 characters.';
  END IF;

  IF v_name !~ '^[A-Za-z0-9_''-]+$' THEN
    RAISE EXCEPTION 'Username must only include letters, numbers, hyphens, underscores, and apostrophes.';
  END IF;

  INSERT INTO public.managers (user_id, manager_name)
  VALUES (NEW.id, v_name)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.join_league(p_league_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid          uuid := (SELECT auth.uid());
  v_phase        text;
  v_locked       boolean;
  v_draft_order  jsonb;
  v_member_count int;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT COALESCE(ss.phase, 'active') INTO v_phase
  FROM public.system_state ss
  ORDER BY ss.updated_at DESC
  LIMIT 1;

  IF COALESCE(v_phase, 'active') = 'post_season' THEN
    RAISE EXCEPTION 'You cannot join a league during the post-season.';
  END IF;

  IF p_league_id IS NULL THEN
    RAISE EXCEPTION 'League not found.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.managers m WHERE m.user_id = v_uid) THEN
    RAISE EXCEPTION 'Manager profile not found.';
  END IF;

  SELECT l.locked, l.draft_order INTO v_locked, v_draft_order
  FROM public.leagues l
  WHERE l.league_id = p_league_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'League not found.';
  END IF;

  IF v_locked THEN
    RAISE EXCEPTION 'League is currently closed for joining.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.league_members lm
    WHERE lm.league_id = p_league_id AND lm.user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'You are already in this league.';
  END IF;

  SELECT COUNT(*) INTO v_member_count
  FROM public.league_members lm
  WHERE lm.league_id = p_league_id;

  IF v_member_count >= 5 THEN
    RAISE EXCEPTION 'League is full.';
  END IF;

  INSERT INTO public.league_members (league_id, user_id)
  VALUES (p_league_id, v_uid);

  IF v_draft_order IS NOT NULL THEN
    UPDATE public.leagues
    SET draft_order = NULL, pick_turn = NULL
    WHERE league_id = p_league_id;
  END IF;

  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.kick_member(p_league_id uuid, p_target_user_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid         uuid := (SELECT auth.uid());
  v_owner       uuid;
  v_locked      boolean;
  v_draft_order jsonb;
  v_owner_name  text;
  v_target_name text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF p_league_id IS NULL OR p_target_user_id IS NULL THEN
    RAISE EXCEPTION 'League and target member are required.';
  END IF;

  SELECT l.league_owner, l.locked, l.draft_order
  INTO v_owner, v_locked, v_draft_order
  FROM public.leagues l
  WHERE l.league_id = p_league_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'League not found.';
  END IF;

  IF v_owner IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'Only the league owner can kick members.';
  END IF;

  IF v_locked THEN
    RAISE EXCEPTION 'Cannot kick members once the draft has begun.';
  END IF;

  IF p_target_user_id = v_uid THEN
    RAISE EXCEPTION 'You cannot kick yourself from the league.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.league_members lm
    WHERE lm.league_id = p_league_id AND lm.user_id = p_target_user_id
  ) THEN
    RAISE EXCEPTION 'Member is not in this league.';
  END IF;

  SELECT m.manager_name INTO v_owner_name FROM public.managers m WHERE m.user_id = v_uid;
  SELECT m.manager_name INTO v_target_name FROM public.managers m WHERE m.user_id = p_target_user_id;

  DELETE FROM public.teams
  WHERE league_id = p_league_id AND team_owner = p_target_user_id;

  PERFORM set_config('app.skip_leave_history', 'true', true);
  DELETE FROM public.league_members
  WHERE league_id = p_league_id AND user_id = p_target_user_id;

  IF v_draft_order IS NOT NULL THEN
    UPDATE public.leagues
    SET draft_order = NULL, pick_turn = NULL
    WHERE league_id = p_league_id;
  END IF;

  PERFORM public.append_league_history(
    p_league_id,
    '|1' || COALESCE(v_owner_name, 'Owner') || ' has kicked |1' || COALESCE(v_target_name, 'a manager') || ' from the league.'
  );

  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.league_chat_broadcast_trigger()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  PERFORM realtime.broadcast_changes(
    'league:' || COALESCE(NEW.league_id, OLD.league_id)::text || ':chat',
    TG_OP,
    TG_OP,
    TG_TABLE_NAME,
    TG_TABLE_SCHEMA,
    NEW,
    OLD
  );

  RETURN COALESCE(NEW, OLD);
END;
$function$;

CREATE OR REPLACE FUNCTION public.league_events_to_history()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_season         bigint;
  v_phase          text;
  v_season_end_at  timestamptz;
  v_next_season_at timestamptz;
BEGIN
  IF TG_TABLE_SCHEMA = 'public' AND TG_TABLE_NAME = 'events' THEN
    IF TG_OP = 'UPDATE' THEN
      IF COALESCE(OLD.complete, false) = false AND NEW.complete = true THEN
        IF current_setting('app.skip_event_banner', true) = 'true' THEN
          RETURN NEW;
        END IF;

        SELECT s.season, s.phase, s.season_end_at, s.next_season_at
        INTO v_season, v_phase, v_season_end_at, v_next_season_at
        FROM public.system_state AS s
        ORDER BY s.updated_at DESC, s.id DESC
        LIMIT 1;

        INSERT INTO public.system_state (banner_message, season, phase, season_end_at, next_season_at, updated_at)
        VALUES (
          format('Scores are now live for %s!', NEW.name),
          COALESCE(v_season, 14),
          COALESCE(v_phase, 'active'),
          v_season_end_at,
          v_next_season_at,
          now()
        );
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.leagues_to_league_history()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  _owner_name text;
  _draft_order text;
BEGIN
  IF TG_TABLE_SCHEMA = 'public' AND TG_TABLE_NAME = 'leagues' THEN
    IF TG_OP = 'INSERT' THEN
      SELECT m.manager_name INTO _owner_name
      FROM public.managers m
      WHERE m.user_id = NEW.league_owner
      LIMIT 1;

      PERFORM public.append_league_history(
        NEW.league_id,
        '|1' || COALESCE(_owner_name, '[unknown owner]') || ' has created |4' || NEW.league_name || '!'
      );

    ELSIF TG_OP = 'UPDATE' THEN
      IF (OLD.locked IS DISTINCT FROM NEW.locked) AND NEW.locked IS true THEN
        PERFORM public.append_league_history(NEW.league_id, '|0[The draft has been started!]');
      END IF;

      IF NEW.draft_order IS NOT NULL AND NEW.draft_order IS DISTINCT FROM OLD.draft_order THEN
        SELECT m.manager_name INTO _owner_name
        FROM public.managers m
        WHERE m.user_id = NEW.league_owner
        LIMIT 1;

        _draft_order := NEW.draft_order::text;

        PERFORM public.append_league_history(
          NEW.league_id,
          '|1' || COALESCE(_owner_name, '(unknown owner)') || ' has updated the draft order to |8' || _draft_order || '!'
        );
      END IF;

      IF NEW.forfeit IS DISTINCT FROM OLD.forfeit THEN
        SELECT m.manager_name INTO _owner_name
        FROM public.managers m
        WHERE m.user_id = NEW.league_owner
        LIMIT 1;

        PERFORM public.append_league_history(
          NEW.league_id,
          '|1' || COALESCE(_owner_name, '(unknown owner)') || ' has set the forfeit to |3[' || COALESCE(NEW.forfeit, 'null') || ']!'
        );
      END IF;

      IF COALESCE(OLD.draft_complete, false) = false
         AND COALESCE(NEW.draft_complete, false) = true THEN
        PERFORM public.append_league_history(
          NEW.league_id,
          '|0[The draft is complete!]'
        );
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.leave_league(p_league_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid          uuid := (SELECT auth.uid());
  v_owner        uuid;
  v_locked       boolean;
  v_draft_order  jsonb;
  v_member_count int;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF p_league_id IS NULL THEN
    RAISE EXCEPTION 'User is not in this league.';
  END IF;

  SELECT l.league_owner, l.locked, l.draft_order
  INTO v_owner, v_locked, v_draft_order
  FROM public.leagues l
  WHERE l.league_id = p_league_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'User is not in this league.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.league_members lm
    WHERE lm.league_id = p_league_id AND lm.user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'User is not in this league.';
  END IF;

  IF v_locked THEN
    RAISE EXCEPTION 'You cannot leave a league once the draft has begun.';
  END IF;

  SELECT COUNT(*) INTO v_member_count
  FROM public.league_members lm
  WHERE lm.league_id = p_league_id;

  IF v_owner = v_uid THEN
    IF v_member_count <> 1 THEN
      RAISE EXCEPTION 'You cannot leave a league you own that is not empty!';
    END IF;

    PERFORM set_config('app.skip_leave_history', 'true', true);
    DELETE FROM public.teams
    WHERE league_id = p_league_id AND team_owner = v_uid;

    DELETE FROM public.leagues
    WHERE league_id = p_league_id;
  ELSE
    DELETE FROM public.teams
    WHERE league_id = p_league_id AND team_owner = v_uid;

    DELETE FROM public.league_members
    WHERE league_id = p_league_id AND user_id = v_uid;

    IF v_draft_order IS NOT NULL THEN
      UPDATE public.leagues
      SET draft_order = NULL, pick_turn = NULL
      WHERE league_id = p_league_id;
    END IF;
  END IF;

  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.league_members_to_league_history()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  _manager_name text;
  _league_name text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF current_setting('app.skip_join_history', true) = 'true' THEN
      RETURN NEW;
    END IF;

    SELECT m.manager_name INTO _manager_name
    FROM public.managers m
    WHERE m.user_id = NEW.user_id;

    SELECT l.league_name INTO _league_name
    FROM public.leagues l
    WHERE l.league_id = NEW.league_id;

    IF _league_name IS NOT NULL THEN
      PERFORM public.append_league_history(
        NEW.league_id,
        '|1' || COALESCE(_manager_name, '(unknown manager)') || ' has joined |4' || _league_name || '!'
      );
    END IF;
    RETURN NEW;

  ELSIF TG_OP = 'DELETE' THEN
    IF current_setting('app.skip_leave_history', true) = 'true' THEN
      RETURN OLD;
    END IF;

    SELECT m.manager_name INTO _manager_name
    FROM public.managers m
    WHERE m.user_id = OLD.user_id;

    SELECT l.league_name INTO _league_name
    FROM public.leagues l
    WHERE l.league_id = OLD.league_id;

    IF _league_name IS NOT NULL THEN
      PERFORM public.append_league_history(
        OLD.league_id,
        '|1' || COALESCE(_manager_name, '(unknown manager)') || ' has left |4' || _league_name || '.'
      );
    END IF;
    RETURN OLD;
  END IF;

  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.master_update()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  -- Start an explicit transaction to ensure atomicity
  PERFORM pg_advisory_xact_lock(1);

  -- Call the update functions
  PERFORM public.update_cum_points();
  PERFORM public.update_team_points();

EXCEPTION WHEN OTHERS THEN
  -- Reraise the error to ensure the caller sees the failure and transaction is rolled back
  RAISE;
END;
$function$;

CREATE OR REPLACE FUNCTION public.pick_player(p_league_id uuid, p_player_name text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid            uuid := (SELECT auth.uid());
  v_team_id        uuid;
  v_locked         boolean;
  v_draft_complete boolean;
  v_pick_turn      uuid;
  v_direction      int;
  v_draft_order    uuid[];
  v_team_count     int;
  v_idx            int;
  v_next_idx       int;
  v_next_pick      uuid;
  v_complete       boolean := false;
  v_draft_json     jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF p_league_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.league_members lm
    WHERE lm.league_id = p_league_id AND lm.user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'You are not in this league!';
  END IF;

  SELECT t.team_id INTO v_team_id
  FROM public.teams t
  WHERE t.league_id = p_league_id AND t.team_owner = v_uid;

  IF v_team_id IS NULL THEN
    RAISE EXCEPTION 'You do not have a team!';
  END IF;

  SELECT l.locked, l.draft_complete, l.pick_turn, l.pick_direction, l.draft_order
  INTO v_locked, v_draft_complete, v_pick_turn, v_direction, v_draft_json
  FROM public.leagues l
  WHERE l.league_id = p_league_id
  FOR UPDATE;

  IF NOT v_locked THEN
    RAISE EXCEPTION 'The draft hasn''t begun yet!';
  END IF;

  IF v_draft_complete THEN
    RAISE EXCEPTION 'The draft is over!';
  END IF;

  IF v_pick_turn IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'It''s not your turn to pick a player!';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.players p WHERE p.name = p_player_name) THEN
    RAISE EXCEPTION 'Entered player is not in the player pool!';
  END IF;

  SELECT COUNT(*) INTO v_team_count
  FROM public.team_players tp
  WHERE tp.team_id = v_team_id
    AND tp.left_at IS NULL;

  IF v_team_count >= 5 THEN
    RAISE EXCEPTION 'This team is full!';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.team_players tp
    WHERE tp.league_id = p_league_id
      AND tp.player_name = p_player_name
  ) THEN
    RAISE EXCEPTION 'This player has already been picked!';
  END IF;

  SELECT ARRAY(
    SELECT elem::uuid
    FROM jsonb_array_elements_text(v_draft_json) WITH ORDINALITY AS t(elem, ord)
    ORDER BY ord
  ) INTO v_draft_order;

  v_direction := COALESCE(v_direction, 1);
  v_idx := array_position(v_draft_order, v_uid);
  IF v_idx IS NULL THEN
    RAISE EXCEPTION 'User not found in draft order.';
  END IF;

  v_next_idx := v_idx + v_direction;
  IF v_next_idx > array_length(v_draft_order, 1) OR v_next_idx < 1 THEN
    v_direction := v_direction * -1;
    v_next_idx := v_idx;
    IF v_direction = -1 AND v_team_count = 4 THEN
      v_complete := true;
    END IF;
  END IF;

  v_next_pick := v_draft_order[v_next_idx];

  INSERT INTO public.team_players (league_id, team_id, player_name)
  VALUES (p_league_id, v_team_id, p_player_name);

  UPDATE public.leagues
  SET pick_turn = CASE WHEN v_complete THEN NULL ELSE v_next_pick END,
      pick_direction = v_direction,
      draft_complete = CASE WHEN v_complete THEN true ELSE draft_complete END
  WHERE league_id = p_league_id;

  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.rename_team(p_league_id uuid, p_team_name text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid            uuid := (SELECT auth.uid());
  v_draft_complete boolean;
  v_owner_name     text;
  v_name           text := trim(COALESCE(p_team_name, ''));
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF p_league_id IS NULL THEN
    RAISE EXCEPTION 'You are not in this league!';
  END IF;

  SELECT l.draft_complete INTO v_draft_complete
  FROM public.leagues l
  WHERE l.league_id = p_league_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'You are not in this league!';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.league_members lm
    WHERE lm.league_id = p_league_id AND lm.user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'You are not in this league!';
  END IF;

  IF COALESCE(v_draft_complete, false) IS TRUE THEN
    RAISE EXCEPTION 'Cannot rename your team after the draft is complete.';
  END IF;

  IF char_length(v_name) < 4 OR char_length(v_name) > 24 THEN
    RAISE EXCEPTION 'Team name must be between 4 and 24 characters.';
  END IF;

  IF v_name !~ '^[A-Za-z0-9_'' -]+$' THEN
    RAISE EXCEPTION 'Team name must only include letters, numbers, spaces, hyphens, underscores, and apostrophes.';
  END IF;

  UPDATE public.teams
  SET team_name = v_name
  WHERE league_id = p_league_id AND team_owner = v_uid;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'You do not have a team in this league yet.';
  END IF;

  SELECT m.manager_name INTO v_owner_name FROM public.managers m WHERE m.user_id = v_uid;
  PERFORM public.append_league_history(
    p_league_id,
    '|1' || COALESCE(v_owner_name, 'Manager') || ' has renamed their team to |4' || v_name || '!'
  );

  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.reset_draft(p_league_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid            uuid := (SELECT auth.uid());
  v_owner          uuid;
  v_owner_name     text;
  v_locked         boolean;
  v_draft_complete boolean;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF p_league_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.league_members lm
    WHERE lm.league_id = p_league_id AND lm.user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'You are not currently in this league.';
  END IF;

  SELECT m.manager_name INTO v_owner_name
  FROM public.managers m
  WHERE m.user_id = v_uid;

  SELECT l.league_owner, l.locked, l.draft_complete
  INTO v_owner, v_locked, v_draft_complete
  FROM public.leagues l
  WHERE l.league_id = p_league_id
  FOR UPDATE;

  IF v_owner IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'Only the league owner can reset the draft.';
  END IF;

  IF COALESCE(v_locked, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'The draft has not started yet.';
  END IF;

  IF COALESCE(v_draft_complete, false) IS TRUE THEN
    RAISE EXCEPTION 'Cannot reset a draft that is already complete.';
  END IF;

  DELETE FROM public.team_players
  WHERE league_id = p_league_id;

  UPDATE public.leagues
  SET locked = false,
      draft_order = NULL,
      pick_turn = NULL,
      pick_direction = 1,
      draft_complete = false
  WHERE league_id = p_league_id
    AND league_owner = v_uid;

  PERFORM public.append_league_history(
    p_league_id,
    '|1' || COALESCE(v_owner_name, 'Owner') || ' has reset the unfinished draft.'
  );

  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_forfeit(p_league_id uuid, p_forfeit text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid     uuid := (SELECT auth.uid());
  v_owner   uuid;
  v_locked  boolean;
  v_forfeit text := trim(COALESCE(p_forfeit, ''));
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF char_length(v_forfeit) < 4 OR char_length(v_forfeit) > 64 THEN
    RAISE EXCEPTION 'Forfeit must be between 4 and 64 characters.';
  END IF;

  IF v_forfeit !~ '^[A-Za-z0-9_'' !.,$?:()-]+$' THEN
    RAISE EXCEPTION 'Forfeit contains unsupported characters.';
  END IF;

  IF p_league_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.league_members lm
    WHERE lm.league_id = p_league_id AND lm.user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'You are not currently in this league.';
  END IF;

  SELECT l.league_owner, l.locked
  INTO v_owner, v_locked
  FROM public.leagues l
  WHERE l.league_id = p_league_id
  FOR UPDATE;

  IF v_owner IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'Only the league owner can set the forfeit';
  END IF;

  IF v_locked THEN
    RAISE EXCEPTION 'Cannot change forfeit once the draft has begun.';
  END IF;

  UPDATE public.leagues
  SET forfeit = v_forfeit
  WHERE league_id = p_league_id;

  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_trade_email_opt_in(p_opt_in boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_val boolean := COALESCE(p_opt_in, true);
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  UPDATE public.managers
  SET trade_email_opt_in = v_val
  WHERE user_id = v_uid;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Manager profile not found.';
  END IF;

  RETURN v_val;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_global_leaderboard(p_limit integer DEFAULT 50)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid         uuid := (SELECT auth.uid());
  v_limit       integer := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100);
  v_total_teams integer;
  v_top_teams   jsonb;
  v_my_ranks    jsonb;
BEGIN
  WITH team_totals AS (
    SELECT
      t.team_id,
      t.league_id,
      l.league_name,
      t.team_owner AS user_id,
      m.manager_name AS username,
      t.team_name AS teamname,
      COALESCE(SUM(tp.points), 0) AS total_points,
      t.created_at
    FROM public.teams t
    LEFT JOIN public.leagues l ON l.league_id = t.league_id
    LEFT JOIN public.managers m ON m.user_id = t.team_owner
    LEFT JOIN public.team_players tp ON tp.team_id = t.team_id
    GROUP BY t.team_id, t.league_id, l.league_name, t.team_owner, m.manager_name, t.team_name, t.created_at
  ),
  ranked AS (
    SELECT
      RANK() OVER (ORDER BY total_points DESC)::integer AS rank,
      COUNT(*) OVER ()::integer AS total_teams,
      team_id,
      league_id,
      league_name,
      user_id,
      username,
      teamname,
      total_points,
      created_at
    FROM team_totals
  )
  SELECT
    COALESCE(MAX(total_teams), 0),
    COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'rank', r.rank,
          'team_id', r.team_id,
          'league_name', r.league_name,
          'user_id', r.user_id,
          'username', r.username,
          'teamname', r.teamname,
          'total_points', r.total_points
        )
        ORDER BY r.rank ASC, r.created_at ASC, r.teamname ASC
      )
      FROM (SELECT * FROM ranked ORDER BY rank ASC, created_at ASC, teamname ASC LIMIT v_limit) r
    ), '[]'::jsonb),
    COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'rank', r.rank,
          'total_teams', r.total_teams,
          'team_id', r.team_id,
          'league_id', r.league_id,
          'league_name', r.league_name,
          'teamname', r.teamname,
          'total_points', r.total_points
        )
        ORDER BY r.rank ASC, r.created_at ASC
      )
      FROM ranked r
      WHERE v_uid IS NOT NULL AND r.user_id = v_uid
    ), '[]'::jsonb)
  INTO v_total_teams, v_top_teams, v_my_ranks
  FROM ranked;

  RETURN jsonb_build_object(
    'total_teams', COALESCE(v_total_teams, 0),
    'top_teams', COALESCE(v_top_teams, '[]'::jsonb),
    'my_ranks', COALESCE(v_my_ranks, '[]'::jsonb)
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.enter_post_season(
  p_next_season_at timestamptz DEFAULT NULL,
  p_banner_message text DEFAULT NULL
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_current_season     integer;
  v_season_end_at      timestamptz;
  v_deleted_incomplete integer := 0;
  v_champion           jsonb := NULL;
  v_winner             record;
  v_banner             text;
BEGIN
  PERFORM pg_advisory_xact_lock(2);
  PERFORM set_config('app.skip_leave_history', 'true', true);

  SELECT COALESCE(ss.season, 13)::integer, ss.season_end_at
  INTO v_current_season, v_season_end_at
  FROM public.system_state ss
  ORDER BY ss.updated_at DESC
  LIMIT 1;

  v_current_season := COALESCE(v_current_season, 13);

  DELETE FROM public.leagues WHERE draft_complete IS NOT TRUE;
  GET DIAGNOSTICS v_deleted_incomplete = ROW_COUNT;
  DELETE FROM public.trade_requests WHERE true;

  SELECT
    t.team_id,
    t.team_owner AS user_id,
    COALESCE(m.manager_name, 'Unknown') AS username,
    t.team_name AS teamname,
    l.league_name,
    COALESCE(SUM(tp.points), 0)::bigint AS total_points,
    COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'player_name', tp2.player_name,
          'points', tp2.points,
          'active', (tp2.left_at IS NULL)
        )
        ORDER BY (tp2.left_at IS NOT NULL) ASC, tp2.points DESC, tp2.player_name ASC
      )
      FROM public.team_players tp2
      WHERE tp2.team_id = t.team_id
    ), '[]'::jsonb) AS roster_snapshot
  INTO v_winner
  FROM public.teams t
  JOIN public.leagues l ON l.league_id = t.league_id
  LEFT JOIN public.managers m ON m.user_id = t.team_owner
  LEFT JOIN public.team_players tp ON tp.team_id = t.team_id
  WHERE l.draft_complete IS TRUE
  GROUP BY t.team_id, t.team_owner, m.manager_name, t.team_name, l.league_name, t.created_at
  ORDER BY total_points DESC, t.created_at ASC
  LIMIT 1;

  IF FOUND THEN
    INSERT INTO public.hall_of_fame (
      season, user_id, username, teamname, league_name, total_points, roster_snapshot
    )
    VALUES (
      v_current_season,
      v_winner.user_id,
      v_winner.username,
      v_winner.teamname,
      v_winner.league_name,
      v_winner.total_points,
      v_winner.roster_snapshot
    )
    ON CONFLICT (season) DO UPDATE
    SET
      user_id = EXCLUDED.user_id,
      username = EXCLUDED.username,
      teamname = EXCLUDED.teamname,
      league_name = EXCLUDED.league_name,
      total_points = EXCLUDED.total_points,
      roster_snapshot = EXCLUDED.roster_snapshot,
      archived_at = now();

    v_champion := jsonb_build_object(
      'season', v_current_season,
      'user_id', v_winner.user_id,
      'username', v_winner.username,
      'teamname', v_winner.teamname,
      'league_name', v_winner.league_name,
      'total_points', v_winner.total_points
    );
  END IF;

  v_season_end_at := COALESCE(v_season_end_at, now());
  v_banner := COALESCE(
    NULLIF(trim(COALESCE(p_banner_message, '')), ''),
    format('Season %s is complete! Welcome to the post-season.', v_current_season)
  );

  INSERT INTO public.system_state (banner_message, season, phase, season_end_at, next_season_at)
  VALUES (v_banner, v_current_season, 'post_season', v_season_end_at, p_next_season_at);

  PERFORM public.compute_global_stats();

  RETURN jsonb_build_object(
    'season', v_current_season,
    'phase', 'post_season',
    'deleted_incomplete_leagues', v_deleted_incomplete,
    'champion', v_champion,
    'next_season_at', p_next_season_at
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.start_new_season(p_season_end_at timestamptz DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_current_season integer;
  v_new_season     integer;
  v_champion       jsonb := NULL;
  v_winner         record;
BEGIN
  PERFORM pg_advisory_xact_lock(2);
  PERFORM set_config('app.skip_leave_history', 'true', true);

  SELECT COALESCE(ss.season, 13)::integer INTO v_current_season
  FROM public.system_state ss
  ORDER BY ss.updated_at DESC
  LIMIT 1;

  v_current_season := COALESCE(v_current_season, 13);
  v_new_season := v_current_season + 1;

  SELECT
    t.team_id,
    t.team_owner AS user_id,
    COALESCE(m.manager_name, 'Unknown') AS username,
    t.team_name AS teamname,
    l.league_name,
    COALESCE(SUM(tp.points), 0)::bigint AS total_points,
    COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'player_name', tp2.player_name,
          'points', tp2.points,
          'active', (tp2.left_at IS NULL)
        )
        ORDER BY (tp2.left_at IS NOT NULL) ASC, tp2.points DESC, tp2.player_name ASC
      )
      FROM public.team_players tp2
      WHERE tp2.team_id = t.team_id
    ), '[]'::jsonb) AS roster_snapshot
  INTO v_winner
  FROM public.teams t
  JOIN public.leagues l ON l.league_id = t.league_id
  LEFT JOIN public.managers m ON m.user_id = t.team_owner
  LEFT JOIN public.team_players tp ON tp.team_id = t.team_id
  WHERE l.draft_complete IS TRUE
  GROUP BY t.team_id, t.team_owner, m.manager_name, t.team_name, l.league_name, t.created_at
  ORDER BY total_points DESC, t.created_at ASC
  LIMIT 1;

  IF FOUND THEN
    INSERT INTO public.hall_of_fame (
      season, user_id, username, teamname, league_name, total_points, roster_snapshot
    )
    VALUES (
      v_current_season,
      v_winner.user_id,
      v_winner.username,
      v_winner.teamname,
      v_winner.league_name,
      v_winner.total_points,
      v_winner.roster_snapshot
    )
    ON CONFLICT (season) DO UPDATE
    SET
      user_id = EXCLUDED.user_id,
      username = EXCLUDED.username,
      teamname = EXCLUDED.teamname,
      league_name = EXCLUDED.league_name,
      total_points = EXCLUDED.total_points,
      roster_snapshot = EXCLUDED.roster_snapshot,
      archived_at = now();

    v_champion := jsonb_build_object(
      'season', v_current_season,
      'user_id', v_winner.user_id,
      'username', v_winner.username,
      'teamname', v_winner.teamname,
      'league_name', v_winner.league_name,
      'total_points', v_winner.total_points
    );
  END IF;

  DELETE FROM public.trade_requests WHERE true;
  DELETE FROM public.trades WHERE true;
  DELETE FROM public.trade_windows WHERE true;
  DELETE FROM public.league_chat WHERE true;
  DELETE FROM public.league_history WHERE true;
  DELETE FROM public.team_players WHERE true;
  DELETE FROM public.teams WHERE true;
  DELETE FROM public.league_members WHERE true;
  DELETE FROM public.leagues WHERE true;

  UPDATE public.players SET cum_points = 0, qualified = false WHERE true;

  INSERT INTO public.system_state (banner_message, season, phase, season_end_at, next_season_at)
  VALUES (
    format('Welcome to Season %s!', v_new_season),
    v_new_season,
    'active',
    p_season_end_at,
    NULL
  );

  PERFORM public.compute_global_stats();

  RETURN jsonb_build_object(
    'archived_season', v_current_season,
    'new_season', v_new_season,
    'champion', v_champion,
    'season_end_at', p_season_end_at
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.submit_event_scores(p_event_id uuid, p_rows jsonb, p_publish_banner boolean DEFAULT true)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_event_id uuid;
  v_count    int;
BEGIN
  SELECT e.id INTO v_event_id
  FROM public.events e
  WHERE e.id = p_event_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event % not found.', p_event_id;
  END IF;

  IF EXISTS (SELECT 1 FROM public.score_history sh WHERE sh.event = p_event_id) THEN
    RAISE EXCEPTION 'Event % already has rows in score_history.', p_event_id;
  END IF;

  IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows) = 0 THEN
    RAISE EXCEPTION 'No player score rows supplied.';
  END IF;

  INSERT INTO public.score_history (player, event, rank, points)
  SELECT r.player, p_event_id, r.rank, r.points
  FROM jsonb_to_recordset(p_rows) AS r(player text, rank int, points int);

  v_count := jsonb_array_length(p_rows);

  PERFORM public.master_update();

  IF COALESCE(p_publish_banner, true) IS NOT TRUE THEN
    PERFORM set_config('app.skip_event_banner', 'true', true);
  END IF;

  UPDATE public.events
  SET complete = true
  WHERE id = p_event_id;

  RETURN v_count;
END;
$function$;

CREATE OR REPLACE FUNCTION public.teams_event_to_history()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  _owner_name text;
begin
  -- Resolve owner display name
  select m.manager_name into _owner_name
  from public.managers m
  where m.user_id = NEW.team_owner
  limit 1;

  perform public.append_league_history(
    NEW.league_id,
    '|1' || coalesce(_owner_name, '[unknown owner]') || ' has established |4' || NEW.team_name || '!'
  );

  return NEW;
end;
$function$;

CREATE OR REPLACE FUNCTION public.trades_to_league_history_msg()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_league_id uuid;
  v_user_a text;
  v_user_b text;
  v_player_a text;
  v_player_b text;
  v_message text;
BEGIN
  IF NEW.completed_at IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT t.league_id,
         ma.manager_name AS user_a,
         mb.manager_name AS user_b,
         NEW.initiator_player AS player_a,
         NEW.receiver_player AS player_b
    INTO v_league_id, v_user_a, v_user_b, v_player_a, v_player_b
  FROM public.trades t
  LEFT JOIN public.managers ma ON ma.user_id = t.initiator_id
  LEFT JOIN public.managers mb ON mb.user_id = t.receiver_id
  WHERE t.trade_id = NEW.trade_id;

  v_message :=
    '|1' || COALESCE(v_user_a, '[the market]') ||
    ' has traded ' ||
    '|7[' || COALESCE(v_player_a, '') ||
    '] to |1' || COALESCE(v_user_b, '[the market]') ||
    ' and received ' ||
    '|8[' || COALESCE(v_player_b, '') ||
    '] in return!';

  PERFORM public.append_league_history(v_league_id, v_message);

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.update_cum_points()
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_current_season integer;
BEGIN
  SELECT ss.season::integer INTO v_current_season
  FROM public.system_state ss
  ORDER BY ss.updated_at DESC
  LIMIT 1;

  IF v_current_season IS NULL THEN
    RAISE EXCEPTION 'system_state.season is NULL or system_state has no rows';
  END IF;

  UPDATE public.players p
  SET cum_points = COALESCE(s.total_points, 0)
  FROM (
    SELECT sh.player, SUM(sh.points) AS total_points
    FROM public.score_history sh
    JOIN public.events e ON e.id = sh.event
    WHERE e.season = v_current_season
    GROUP BY sh.player
  ) s
  WHERE s.player = p.name;

  UPDATE public.players p
  SET cum_points = 0
  WHERE NOT EXISTS (
    SELECT 1
    FROM public.score_history sh
    JOIN public.events e ON e.id = sh.event
    WHERE sh.player = p.name
      AND e.season = v_current_season
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.update_team_points()
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_current_season integer;
BEGIN
  SELECT ss.season::integer INTO v_current_season
  FROM public.system_state ss
  ORDER BY ss.updated_at DESC
  LIMIT 1;

  IF v_current_season IS NULL THEN
    RAISE EXCEPTION 'system_state.season is NULL or system_state has no rows';
  END IF;

  -- Aggregate points only for current-season score_history rows whose event.start_weekend
  -- falls strictly after tp.joined_at and (tp.left_at IS NULL OR <= tp.left_at)
  WITH sh_events AS (
    SELECT sh.id AS sh_id, sh.player AS player_name, sh.points, e.start_weekend
    FROM public.score_history sh
    JOIN public.events e ON e.id = sh.event
    WHERE e.season = v_current_season
  ),
  player_totals AS (
    SELECT
      tp.roster_id,
      tp.player_name,
      COALESCE(SUM(se.points), 0) AS total_points
    FROM public.team_players tp
    LEFT JOIN sh_events se
      ON se.player_name = tp.player_name
      AND se.start_weekend > tp.joined_at
      AND (tp.left_at IS NULL OR se.start_weekend <= tp.left_at)
    GROUP BY tp.roster_id, tp.player_name
  )
  UPDATE public.team_players tp
  SET points = pt.total_points
  FROM player_totals pt
  WHERE tp.roster_id = pt.roster_id
    AND tp.player_name = pt.player_name;
END;
$function$;

CREATE OR REPLACE FUNCTION public.force_league_chat_created_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  NEW.created_at := now();
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.enter_post_season(timestamptz, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enter_post_season(timestamptz, text) TO service_role;

REVOKE ALL ON FUNCTION public.start_new_season(timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.start_new_season(timestamptz) TO service_role;

REVOKE ALL ON FUNCTION public.submit_event_scores(uuid, jsonb, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_event_scores(uuid, jsonb, boolean) TO service_role;

REVOKE ALL ON FUNCTION public.master_update() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.master_update() TO service_role;

REVOKE ALL ON FUNCTION public.compute_global_stats() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.compute_global_stats() TO service_role;

REVOKE ALL ON FUNCTION public.append_league_history(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.append_league_history(uuid, text) TO service_role;

REVOKE ALL ON FUNCTION public.update_cum_points() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_cum_points() TO service_role;

REVOKE ALL ON FUNCTION public.update_team_points() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_team_points() TO service_role;

REVOKE ALL ON FUNCTION public.force_league_chat_created_at() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.force_league_chat_created_at() TO service_role;
