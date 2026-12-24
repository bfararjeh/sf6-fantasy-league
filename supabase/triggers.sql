-- SF6 Fantasy League — Triggers Snapshot (project: idnmrntzyljrppeocbpa)

-- auth.users
CREATE TRIGGER on_auth_user_created
	AFTER INSERT ON auth.users
	FOR EACH ROW
	EXECUTE FUNCTION public.handle_new_auth_user();

-- public.events
CREATE TRIGGER trg_event_complete_to_true
	AFTER UPDATE OF complete ON public.events
	FOR EACH ROW
	EXECUTE FUNCTION public.league_events_to_history();

-- public.league_chat
CREATE TRIGGER trg_force_league_chat_created_at
	BEFORE INSERT ON public.league_chat
	FOR EACH ROW
	EXECUTE FUNCTION public.force_league_chat_created_at();

CREATE TRIGGER league_chat_after_insert_broadcast
	AFTER INSERT ON public.league_chat
	FOR EACH ROW
	EXECUTE FUNCTION public.league_chat_broadcast_trigger();

-- public.league_history
CREATE TRIGGER league_history_broadcast_insert
	AFTER INSERT ON public.league_history
	FOR EACH ROW
	EXECUTE FUNCTION public.handle_league_history_broadcast_insert();

-- public.leagues
CREATE TRIGGER trg_leagues_draft_begin
	AFTER UPDATE OF locked ON public.leagues
	FOR EACH ROW
	EXECUTE FUNCTION public.leagues_to_league_history();

CREATE TRIGGER trg_leagues_draft_complete
	AFTER UPDATE OF draft_complete ON public.leagues
	FOR EACH ROW
	EXECUTE FUNCTION public.leagues_to_league_history();

CREATE TRIGGER trg_leagues_draft_order_change
	AFTER UPDATE OF draft_order ON public.leagues
	FOR EACH ROW
	EXECUTE FUNCTION public.leagues_to_league_history();

CREATE TRIGGER trg_leagues_forfeit_change
	AFTER UPDATE OF forfeit ON public.leagues
	FOR EACH ROW
	EXECUTE FUNCTION public.leagues_to_league_history();

CREATE TRIGGER trg_leagues_on_created
	AFTER INSERT ON public.leagues
	FOR EACH ROW
	EXECUTE FUNCTION public.leagues_to_league_history();

-- public.league_members
CREATE TRIGGER trg_league_members_history
	AFTER INSERT OR DELETE ON public.league_members
	FOR EACH ROW
	EXECUTE FUNCTION public.league_members_to_league_history();

-- public.team_players
CREATE TRIGGER on_team_players_insert_draft_history
	AFTER INSERT ON public.team_players
	FOR EACH ROW
	EXECUTE FUNCTION public.draft_event_to_history();

CREATE TRIGGER team_players_limit_trigger
	BEFORE INSERT OR UPDATE ON public.team_players
	FOR EACH ROW
	EXECUTE FUNCTION public.enforce_team_player_limit();

-- public.teams
CREATE TRIGGER trg_teams_on_created
	AFTER INSERT ON public.teams
	FOR EACH ROW
	EXECUTE FUNCTION public.teams_event_to_history();

-- public.trades
CREATE TRIGGER trg_trades_to_league_history
	AFTER INSERT OR UPDATE OF completed_at ON public.trades
	FOR EACH ROW
	WHEN ((new.completed_at IS NOT NULL))
	EXECUTE FUNCTION public.trades_to_league_history_msg();
