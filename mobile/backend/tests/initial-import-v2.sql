\set ON_ERROR_STOP on
\ir ../003_initial_import_v2.sql
begin;
insert into sector6.homes(id,street,house_number) values
 ('10000000-0000-4000-8000-000000000001','Synthetic A','DEMO A'),
 ('10000000-0000-4000-8000-000000000002','Synthetic B','DEMO B');
insert into sector6.home_source_refs values
 ('DEMO-A','10000000-0000-4000-8000-000000000001'),
 ('DEMO-B','10000000-0000-4000-8000-000000000002');
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
insert into sector6.memberships values
 ('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001',true),
 ('10000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000002',true);
do $$
declare s jsonb:='{"version":2,"batch_id":"DEMO-BATCH","charges":[{"home_ref":"DEMO-A","source_ref":"C1","concept":"mensualidad","period":"2026-01-01","amount_cents":34000}],"payments":[{"home_ref":"DEMO-A","source_ref":"P1","paid_on":"2026-01-02","amount_cents":8000,"status":"confirmed"}],"allocations":[{"home_ref":"DEMO-A","payment_ref":"P1","charge_ref":"C1","amount_cents":8000}],"historical_coverage":[{"home_ref":"DEMO-A","source_ref":"H1","charge_ref":"C1","amount_cents":20000}],"receipts":[{"home_ref":"DEMO-A","source_ref":"R1","payment_ref":"P1","folio":"DEMO-1","issued_on":"2026-01-02","status":"issued"}]}'::jsonb;
 bad jsonb;
begin
 -- Failure after inserts must undo ledger and batch registration.
 bad:=jsonb_set(s,'{historical_coverage,0,amount_cents}','30000');
 begin
  perform sector6.import_initial_v2(bad,repeat('b',64));
  raise exception 'overcoverage accepted';
 exception when invalid_parameter_value then
  if sqlerrm<>'OVERALLOCATED' then raise;end if;
 end;
 if exists(select 1 from sector6.import_batches) or exists(select 1 from sector6.charges) or exists(select 1 from sector6.payments) then raise exception 'atomic rollback failed';end if;
 if sector6.import_initial_v2(s,repeat('a',64))<>'imported' then raise exception 'initial import failed';end if;
 if sector6.import_initial_v2(s,repeat('a',64))<>'duplicate' then raise exception 'replay failed';end if;
 if (select count(*) from sector6.payments)<>1 or (select sum(amount_cents) from sector6.payments)<>8000 or (select sum(amount_cents) from sector6.historical_coverage)<>20000 or (select count(*) from sector6.receipts)<>1 then raise exception 'ledger totals incorrect';end if;
 begin
  perform sector6.import_initial_v2(jsonb_set(s,'{batch_id}','"OTHER-BATCH"'),repeat('c',64));
  raise exception 'existing home overwritten';
 exception when invalid_parameter_value then
  if sqlerrm<>'HOME_NOT_EMPTY' then raise;end if;
 end;
 if (select count(*) from sector6.import_batches)<>1 then raise exception 'failed batch persisted';end if;
 if (select issued_at from sector6.receipts limit 1) is not null then raise exception 'invented timestamp';end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $$ begin
 if (select count(*) from sector6.historical_coverage)<>1 then raise exception 'own coverage hidden';end if;
 begin
  perform sector6.import_initial_v2('{}'::jsonb,repeat('a',64));
  raise exception 'resident import allowed';
 exception when insufficient_privilege then null;end;
 begin
  perform 1 from sector6.home_source_refs;
  raise exception 'mapping access allowed';
 exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
do $$ begin
 if exists(select 1 from sector6.historical_coverage) or exists(select 1 from sector6.receipts) then raise exception 'cross-home leak';end if;
end $$;
reset role;
rollback;
select 'PASS: initial v2 atomic import, rollback, replay, coverage and access isolation' as result;
