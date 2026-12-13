-- REVIEW/LAB ONLY. Requires an existing auth.sessions table and sector6_pilot_server.
-- Run in an isolated synthetic database under a trusted owner with SELECT on auth.sessions.
-- Never expose this schema through PostgREST, and never grant clients access.
begin;
create schema sector6_session_private;
revoke all on schema sector6_session_private from public,anon,authenticated;
grant usage on schema sector6_session_private to sector6_pilot_server;
create function sector6_session_private.session_exists(p_user uuid,p_session uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select p_user is not null and p_session is not null and exists(
  select 1 from auth.sessions s
  where s.id=p_session and s.user_id=p_user
   and (s.not_after is null or s.not_after>pg_catalog.statement_timestamp())
 )
$$;
revoke all on function sector6_session_private.session_exists(uuid,uuid) from public,anon,authenticated;
grant execute on function sector6_session_private.session_exists(uuid,uuid) to sector6_pilot_server;
commit;
