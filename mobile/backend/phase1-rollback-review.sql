-- REVIEW ONLY: stop service first. This is a fail-closed operational rollback,
-- not a migration and not permission to run against a hosted environment.
-- Run only after explicit approval and independent backup/role verification.
begin;
revoke execute on function sector6_session_private.session_exists(uuid,uuid) from sector6_pilot_server;
revoke execute on function sector6_pilot_private.list_homes(uuid) from sector6_pilot_server;
revoke execute on function sector6_pilot_private.read_publication(uuid,uuid) from sector6_pilot_server;
commit;
-- No DELETE/DROP/CASCADE. Per-user grants remain intact for reviewed recovery.
