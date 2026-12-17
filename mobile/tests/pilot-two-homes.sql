-- Disposable test databases only. Execute in the fixture transaction after
-- pilot-multi-scope-lab.sql. No changes to the default single-home pilot.
alter table sector6_pilot_private.pilot_home drop column singleton;
alter table sector6_pilot_private.pilot_home add column slot smallint not null
 default 1 primary key check(slot in (1,2));
