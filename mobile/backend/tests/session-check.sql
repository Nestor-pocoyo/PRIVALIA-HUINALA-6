\set ON_ERROR_STOP on
-- Synthetic shape only, never run against an existing auth schema.
create table auth.sessions(id uuid primary key,user_id uuid references auth.users(id),not_after timestamptz);
revoke all on auth.sessions from public,anon,authenticated;
\ir ../session-check-lab.sql
begin;
insert into auth.users(id) values('00000000-0000-4000-8000-000000000401'),('00000000-0000-4000-8000-000000000402');
insert into auth.sessions values
 ('10000000-0000-4000-8000-000000000401','00000000-0000-4000-8000-000000000401',null),
 ('10000000-0000-4000-8000-000000000402','00000000-0000-4000-8000-000000000401',now()-interval '1 minute');
set local role sector6_pilot_server;
do $$begin
 if not sector6_session_private.session_exists('00000000-0000-4000-8000-000000000401','10000000-0000-4000-8000-000000000401') then raise exception 'active session denied';end if;
 if sector6_session_private.session_exists('00000000-0000-4000-8000-000000000402','10000000-0000-4000-8000-000000000401') then raise exception 'cross-user session';end if;
 if sector6_session_private.session_exists('00000000-0000-4000-8000-000000000401','10000000-0000-4000-8000-000000000402') then raise exception 'expired session';end if;
 if sector6_session_private.session_exists(null,null) then raise exception 'null session';end if;
 begin perform 1 from auth.sessions;raise exception 'session data exposed';exception when insufficient_privilege then null;end;
end$$;
reset role;
delete from auth.sessions where id='10000000-0000-4000-8000-000000000401';
set local role sector6_pilot_server;
do $$begin
 if sector6_session_private.session_exists('00000000-0000-4000-8000-000000000401','10000000-0000-4000-8000-000000000401') then raise exception 'revoked session';end if;
end$$;
reset role;
set local role authenticated;
do $$begin
 begin perform sector6_session_private.session_exists(null,null);raise exception 'client invoked checker';exception when insufficient_privilege then null;end;
end$$;
reset role;
rollback;
select 'PASS: limited session verifier, expiry, user binding, revocation and privilege isolation' as result;
