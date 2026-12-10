\set ON_ERROR_STOP on
\ir ../005_correct_payment_v2.sql
begin;
insert into sector6.homes(id,street,house_number) values
 ('10000000-0000-4000-8000-000000000001','Synthetic A','DEMO A'),
 ('10000000-0000-4000-8000-000000000002','Synthetic B','DEMO B');
insert into sector6.home_source_refs values
 ('DEMO-A','10000000-0000-4000-8000-000000000001'),
 ('DEMO-B','10000000-0000-4000-8000-000000000002');
insert into sector6.charges(home_id,source_ref,concept,period,amount_cents)
 select id,'C1','mensualidad','2026-01-01',34000 from sector6.homes;
insert into sector6.payments(home_id,source_ref,paid_on,amount_cents,status)
 select id,'P1','2026-01-02',8000,'confirmed' from sector6.homes;
insert into sector6.allocations(home_id,payment_id,charge_id,amount_cents)
 select p.home_id,p.id,c.id,8000 from sector6.payments p join sector6.charges c using(home_id);
insert into sector6.historical_coverage(home_id,source_ref,charge_id,amount_cents)
 select home_id,'H1',id,20000 from sector6.charges;
insert into sector6.receipts(home_id,payment_id,folio,issued_on,status,source_ref)
 select home_id,id,'DEMO-'||id,'2026-01-02','issued','R1' from sector6.payments;
do $$
declare alloc jsonb:='[{"charge_ref":"C1","amount_cents":12000}]';
begin
 -- The replacement exceeds the remaining obligation; old payment must survive.
 begin
  perform sector6.correct_payment_v2('BAD','DEMO-A','P1',8000,'2026-01-02','P2',15000,'2026-01-02','[{"charge_ref":"C1","amount_cents":15000}]');
  raise exception 'overcoverage accepted';
 exception when invalid_parameter_value then
  if sqlerrm<>'OVERALLOCATED' then raise;end if;
 end;
 if exists(select 1 from sector6.payment_void_events) or exists(select 1 from sector6.payment_corrections)
 or (select count(*) from sector6.payments where status='confirmed')<>2 or (select count(*) from sector6.receipts where status='issued')<>2
 or (select count(*) from sector6.allocations)<>2 then raise exception 'correction rollback failed';end if;
 if sector6.correct_payment_v2('FIX','DEMO-A','P1',8000,'2026-01-02','P2',12000,'2026-01-02',alloc)<>'corrected' then raise exception 'correction failed';end if;
 if sector6.correct_payment_v2('FIX','DEMO-A','P1',8000,'2026-01-02','P2',12000,'2026-01-02',alloc)<>'duplicate' then raise exception 'correction replay failed';end if;
 begin
  perform sector6.correct_payment_v2('FIX','DEMO-A','P1',8000,'2026-01-02','P2',13000,'2026-01-02',alloc);
  raise exception 'command conflict accepted';
 exception when unique_violation then
  if sqlerrm<>'CORRECTION_COMMAND_CONFLICT' then raise;end if;
 end;
 if (select sum(amount_cents) from sector6.payments where status='confirmed')<>20000
 or (select sum(amount_cents) from sector6.allocations)<>20000
 or (select sum(amount_cents) from sector6.historical_coverage)<>40000
 or (select count(*) from sector6.receipts where status='void')<>1
 or (select count(*) from sector6.receipts)<>2
 or (select count(*) from sector6.payment_corrections)<>1 then raise exception 'corrected ledger mismatch';end if;
 if not exists(select 1 from sector6.payments p join sector6.home_source_refs h using(home_id) where h.home_ref='DEMO-B' and p.source_ref='P1' and p.status='confirmed' and p.amount_cents=8000) then raise exception 'other dwelling changed';end if;
end $$;
set local role authenticated;
do $$ begin
 begin
  perform sector6.correct_payment_v2('DENIED','DEMO-B','P1',8000,'2026-01-02','P3',8000,'2026-01-02','[]');
  raise exception 'resident correction allowed';
 exception when insufficient_privilege then null;end;
 begin
  perform 1 from sector6.payment_corrections;
  raise exception 'resident audit read allowed';
 exception when insufficient_privilege then null;end;
end $$;
reset role;
rollback;
select 'PASS: atomic correction, rollback, replay, audit and isolation' as result;
