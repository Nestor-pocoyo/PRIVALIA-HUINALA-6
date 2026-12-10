\set ON_ERROR_STOP on
\ir ../004_void_payment_v2.sql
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
do $$ begin
 begin
  perform sector6.void_payment_v2('CMD-1','DEMO-A','P1',9000,'2026-01-02');
  raise exception 'changed payment accepted';
 exception when invalid_parameter_value then
  if sqlerrm<>'PAYMENT_CHANGED' then raise;end if;
 end;
 if exists(select 1 from sector6.payment_void_events) then raise exception 'failed command persisted';end if;
 if sector6.void_payment_v2('CMD-1','DEMO-A','P1',8000,'2026-01-02')<>'voided' then raise exception 'void failed';end if;
 if sector6.void_payment_v2('CMD-1','DEMO-A','P1',8000,'2026-01-02')<>'duplicate' then raise exception 'replay failed';end if;
 begin
  perform sector6.void_payment_v2('CMD-1','DEMO-B','P1',8000,'2026-01-02');
  raise exception 'command conflict accepted';
 exception when unique_violation then
  if sqlerrm<>'VOID_COMMAND_CONFLICT' then raise;end if;
 end;
 begin
  perform sector6.void_payment_v2('CMD-2','DEMO-A','P1',8000,'2026-01-02');
  raise exception 'second void accepted';
 exception when invalid_parameter_value then
  if sqlerrm<>'PAYMENT_NOT_CONFIRMED' then raise;end if;
 end;
 if (select count(*) from sector6.payments where status='void')<>1 or (select count(*) from sector6.receipts where status='void')<>1
 or (select count(*) from sector6.allocations)<>1 or (select sum(amount_cents) from sector6.historical_coverage)<>40000
 or (select count(*) from sector6.payment_void_events)<>1 or (select count(*) from sector6.audit_log where action='payment_void_v2')<>1 then raise exception 'void integrity failed';end if;
 if (select jsonb_array_length(prior_allocations) from sector6.payment_void_events)<>1 or (select jsonb_array_length(prior_receipts) from sector6.payment_void_events)<>1 then raise exception 'audit history missing';end if;
end $$;
savepoint before_void_b;
select sector6.void_payment_v2('CMD-B','DEMO-B','P1',8000,'2026-01-02');
rollback to savepoint before_void_b;
do $$ begin
 if exists(select 1 from sector6.payment_void_events where command_id='CMD-B') or (select count(*) from sector6.payments where status='confirmed')<>1 or (select count(*) from sector6.receipts where status='issued')<>1 or (select count(*) from sector6.allocations)<>1 then raise exception 'rollback failed';end if;
end $$;
set local role authenticated;
do $$ begin
 begin
  perform sector6.void_payment_v2('CMD-B','DEMO-B','P1',8000,'2026-01-02');
  raise exception 'resident cancellation allowed';
 exception when insufficient_privilege then null;end;
 begin
  perform 1 from sector6.payment_void_events;
  raise exception 'resident audit access allowed';
 exception when insufficient_privilege then null;end;
end $$;
reset role;
rollback;
select 'PASS: explicit cancellation, audit, replay, cross-home conflict, rollback and denied resident access' as result;
