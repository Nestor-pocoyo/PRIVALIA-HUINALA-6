\set ON_ERROR_STOP on
-- Datos 100% artificiales, desechados al finalizar.
begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002'),('00000000-0000-4000-8000-000000000003');
insert into sector6.homes(id,street,house_number) values
 ('10000000-0000-4000-8000-000000000001','Calle ficticia A','DEMO A'),
 ('10000000-0000-4000-8000-000000000002','Calle ficticia B','DEMO B');
insert into sector6.memberships values
 ('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001',true),
 ('10000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000002',true),
 ('10000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003',false);
insert into sector6.charges(id,home_id,source_ref,concept,amount_cents)
 select case when house_number='DEMO A' then '20000000-0000-4000-8000-000000000001'::uuid else '20000000-0000-4000-8000-000000000002'::uuid end,id,'fixture-charge','mensualidad',34000 from sector6.homes;
insert into sector6.payments(id,home_id,source_ref,paid_on,amount_cents,status)
 select case when house_number='DEMO A' then '30000000-0000-4000-8000-000000000001'::uuid else '30000000-0000-4000-8000-000000000002'::uuid end,id,'fixture-payment',date '2026-01-01',34000,'confirmed' from sector6.homes;
insert into sector6.allocations select c.home_id,p.id,c.id,34000 from sector6.charges c join sector6.payments p using(home_id);
insert into sector6.receipts(home_id,payment_id,folio,issued_at,status)
 select home_id,id,'TEST-'||id,now(),'issued' from sector6.payments;
insert into sector6.requests(home_id,submitted_by,kind) select home_id,user_id,'receipt' from sector6.memberships where active;
insert into sector6.audit_log(action) values ('fixture');
do $$ begin
 begin
  insert into sector6.allocations values ('10000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002',100);
  raise exception 'cross-home allocation unexpectedly allowed';
 exception when foreign_key_violation then null;
 end;
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $$ begin
 if (select count(*) from sector6.homes)<>1 or (select count(*) from sector6.memberships)<>1 or (select count(*) from sector6.charges)<>1 or (select count(*) from sector6.payments)<>1 or (select count(*) from sector6.allocations)<>1 or (select count(*) from sector6.receipts)<>1 or (select count(id) from sector6.requests)<>1 then raise exception 'isolation failed'; end if;
 if exists(select 1 from sector6.payments where home_id='10000000-0000-4000-8000-000000000002') then raise exception 'other home visible'; end if;
 begin
  update sector6.payments set amount_cents=1;
  raise exception 'payment mutation allowed';
 exception when insufficient_privilege then null; end;
 begin
  update sector6.memberships set active=true;
  raise exception 'membership mutation allowed';
 exception when insufficient_privilege then null; end;
 begin
  insert into sector6.requests(home_id,kind) values ('10000000-0000-4000-8000-000000000001','receipt');
  raise exception 'request mutation allowed';
 exception when insufficient_privilege then null; end;
 begin
  perform 1 from sector6.audit_log;
  raise exception 'audit access allowed';
 exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
do $$ begin
 if (select count(*) from sector6.homes)<>1 or exists(select 1 from sector6.homes where house_number='DEMO A') then raise exception 'second user isolation failed';end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
do $$ begin
 if exists(select 1 from sector6.homes) or exists(select 1 from sector6.payments) then raise exception 'inactive member has access';end if;
end $$;
select set_config('request.jwt.claim.sub','',true);
do $$ begin
 if exists(select 1 from sector6.homes) then raise exception 'missing identity has access';end if;
end $$;
reset role;
set local role anon;
do $$ begin
 begin
  perform 1 from sector6.homes;
  raise exception 'anonymous read allowed';
 exception when insufficient_privilege then null;end;
end $$;
reset role;
rollback;
select 'PASS: household isolation, inactive memberships, anonymous access, write denial and cross-home references' as result;

-- Independent migration and synthetic regression tests for replay protection.
\ir ../002_import_batches.sql
begin;
do $$
begin
  if sector6.register_import_batch('SYNTHETIC-001',1,repeat('a',64)) <> 'new' then
    raise exception 'first batch rejected';
  end if;
  if sector6.register_import_batch('SYNTHETIC-001',1,repeat('a',64)) <> 'duplicate' then
    raise exception 'identical replay accepted';
  end if;
  if sector6.register_import_batch('SYNTHETIC-002',1,repeat('a',64)) <> 'duplicate' then
    raise exception 'same content under different ID accepted';
  end if;
  begin
    perform sector6.register_import_batch('SYNTHETIC-001',1,repeat('b',64));
    raise exception 'batch conflict not detected';
  exception when unique_violation then
    if sqlerrm <> 'BATCH_ID_CONFLICT' then raise; end if;
  end;
  begin
    perform sector6.register_import_batch('SYNTHETIC-003',2,repeat('b',64));
    raise exception 'unsupported version accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform sector6.register_import_batch('SYNTHETIC-003',1,'invalid');
    raise exception 'invalid digest accepted';
  exception when invalid_parameter_value then null;
  end;
  if (select count(*) from sector6.import_batches)<>1 then
    raise exception 'incorrect batch count';
  end if;
end $$;
savepoint before_failure;
select sector6.register_import_batch('SYNTHETIC-ROLLBACK',1,repeat('b',64));
rollback to savepoint before_failure;
do $$ begin
  if exists(select 1 from sector6.import_batches where batch_id='SYNTHETIC-ROLLBACK') then
    raise exception 'rollback did not remove registration';
  end if;
  if sector6.register_import_batch('SYNTHETIC-ROLLBACK',1,repeat('b',64))<>'new' then
    raise exception 'rolled back registration cannot retry';
  end if;
end $$;
set local role authenticated;
do $$ begin
  begin
    perform sector6.register_import_batch('SYNTHETIC-DENIED',1,repeat('c',64));
    raise exception 'resident can register batch';
  exception when insufficient_privilege then null;end;
  begin
    perform 1 from sector6.import_batches;
    raise exception 'resident can read batch';
  exception when insufficient_privilege then null;end;
end $$;
reset role;
set local role anon;
do $$ begin
  begin
    perform sector6.register_import_batch('SYNTHETIC-DENIED',1,repeat('c',64));
    raise exception 'anonymous batch registration allowed';
  exception when insufficient_privilege then null;end;
end $$;
reset role;
rollback;
select 'PASS: persistent replay guard, digest duplicate, ID conflict, rollback, invalid input and denied resident/anonymous access' as result;
