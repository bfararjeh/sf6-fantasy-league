-- SF6 Fantasy League — Row-Level Security Policies Snapshot (project: idnmrntzyljrppeocbpa)

-- Enable RLS on all public tables
ALTER TABLE public.distributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.global_stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.league_chat ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.league_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leagues ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.managers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.regions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.score_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trade_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trade_windows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trades ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- public policies
-- ---------------------------------------------------------------------------

CREATE POLICY "Authenticated users can read distributions"
	ON public.distributions
	AS PERMISSIVE
	FOR SELECT
	TO authenticated
	USING (true);

CREATE POLICY "Authenticated users can read events"
	ON public.events
	AS PERMISSIVE
	FOR SELECT
	TO authenticated
	USING (true);

CREATE POLICY "Authenticated users can read global_stats"
	ON public.global_stats
	AS PERMISSIVE
	FOR SELECT
	TO authenticated
	USING (true);

CREATE POLICY "League members can read their league chat"
	ON public.league_chat
	AS PERMISSIVE
	FOR SELECT
	TO authenticated
	USING ((league_id = ( SELECT private.my_league_id() AS my_league_id)));

CREATE POLICY "League members can post chat as themselves"
	ON public.league_chat
	AS PERMISSIVE
	FOR INSERT
	TO authenticated
	WITH CHECK (((league_id IS NOT NULL) AND (league_id = ( SELECT private.my_league_id() AS my_league_id)) AND (sender = ( SELECT private.my_manager_name() AS my_manager_name)) AND (message IS NOT NULL) AND ((char_length(message) >= 1) AND (char_length(message) <= 128))));

CREATE POLICY "League members can read their league history"
	ON public.league_history
	AS PERMISSIVE
	FOR SELECT
	TO authenticated
	USING ((league_id = ( SELECT private.my_league_id() AS my_league_id)));

CREATE POLICY "League members can view their own league"
	ON public.leagues
	AS PERMISSIVE
	FOR SELECT
	TO authenticated
	USING ((league_id = ( SELECT private.my_league_id() AS my_league_id)));

CREATE POLICY "Users can view themselves or leaguemates"
	ON public.managers
	AS PERMISSIVE
	FOR SELECT
	TO authenticated
	USING (((( SELECT auth.uid() AS uid) = user_id) OR ((league_id IS NOT NULL) AND (league_id = ( SELECT private.my_league_id() AS my_league_id)))));

CREATE POLICY "Enable read access for all users"
	ON public.players
	AS PERMISSIVE
	FOR SELECT
	TO authenticated
	USING (true);

CREATE POLICY "Authenticated users can read regions"
	ON public.regions
	AS PERMISSIVE
	FOR SELECT
	TO authenticated
	USING (true);

CREATE POLICY "Authenticated users can read score_history"
	ON public.score_history
	AS PERMISSIVE
	FOR SELECT
	TO authenticated
	USING (true);

CREATE POLICY "Enable read access for all users"
	ON public.system_state
	AS PERMISSIVE
	FOR SELECT
	TO authenticated
	USING (true);

CREATE POLICY "League members can read team rosters in their league"
	ON public.team_players
	AS PERMISSIVE
	FOR SELECT
	TO authenticated
	USING ((league_id = ( SELECT private.my_league_id() AS my_league_id)));

CREATE POLICY "League members can read teams in their league"
	ON public.teams
	AS PERMISSIVE
	FOR SELECT
	TO authenticated
	USING ((league_id = ( SELECT private.my_league_id() AS my_league_id)));

CREATE POLICY "Users can read their own trade requests"
	ON public.trade_requests
	AS PERMISSIVE
	FOR SELECT
	TO authenticated
	USING (((( SELECT auth.uid() AS uid) = initiator_id) OR (( SELECT auth.uid() AS uid) = receiver_id)));

CREATE POLICY "Users can delete their own incomplete trade requests"
	ON public.trade_requests
	AS PERMISSIVE
	FOR DELETE
	TO authenticated
	USING (((( SELECT auth.uid() AS uid) = initiator_id) OR (( SELECT auth.uid() AS uid) = receiver_id)));

CREATE POLICY "Authenticated users can read trade_windows"
	ON public.trade_windows
	AS PERMISSIVE
	FOR SELECT
	TO authenticated
	USING (true);

CREATE POLICY "League members can read their league trades"
	ON public.trades
	AS PERMISSIVE
	FOR SELECT
	TO authenticated
	USING ((league_id = ( SELECT private.my_league_id() AS my_league_id)));

-- ---------------------------------------------------------------------------
-- realtime.messages policies
-- ---------------------------------------------------------------------------

CREATE POLICY "League members can listen to their league broadcast topics"
	ON realtime.messages
	AS PERMISSIVE
	FOR SELECT
	TO authenticated
	USING (((extension = 'broadcast'::text) AND (( SELECT private.my_league_id() AS my_league_id) IS NOT NULL) AND (( SELECT realtime.topic() AS topic) = ANY (ARRAY[(('league:'::text || (( SELECT private.my_league_id() AS my_league_id))::text) || ':chat'::text), (('league:'::text || (( SELECT private.my_league_id() AS my_league_id))::text) || ':history'::text)]))));

-- ---------------------------------------------------------------------------
-- storage.objects policies
-- ---------------------------------------------------------------------------

CREATE POLICY "Authenticated users can read avatars"
	ON storage.objects
	AS PERMISSIVE
	FOR SELECT
	TO authenticated
	USING ((bucket_id = 'avatars'::text));

CREATE POLICY "Users can upload their own avatar"
	ON storage.objects
	AS PERMISSIVE
	FOR INSERT
	TO authenticated
	WITH CHECK (((bucket_id = 'avatars'::text) AND (name = ((( SELECT auth.uid() AS uid))::text || '.webp'::text))));

CREATE POLICY "Users can update their own avatar"
	ON storage.objects
	AS PERMISSIVE
	FOR UPDATE
	TO authenticated
	USING (((bucket_id = 'avatars'::text) AND (name = ((( SELECT auth.uid() AS uid))::text || '.webp'::text))))
	WITH CHECK (((bucket_id = 'avatars'::text) AND (name = ((( SELECT auth.uid() AS uid))::text || '.webp'::text))));

CREATE POLICY "Users can delete their own avatar"
	ON storage.objects
	AS PERMISSIVE
	FOR DELETE
	TO authenticated
	USING (((bucket_id = 'avatars'::text) AND (name = ((( SELECT auth.uid() AS uid))::text || '.webp'::text))));
