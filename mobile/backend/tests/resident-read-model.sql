\set ON_ERROR_STOP on
\ir ../006_resident_read_model.sql
begin;
insert into auth.users(id) values
 ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002'),('00000000-0000-4000-8000-000000000003');
insert into sector6.homes(id,street,house_number) values
 ('10000000-0000-4000-8000-000000000001','Synthetic A','DEMO A'),
 ('10000000-0000-4000-8000-000000000002','Synthetic B','DEMO B'),
 ('10000000-0000-4000-8000-000000000003','Synthetic C','DEMO C');
insert into sector6.memberships values
 ('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001',true),
 ('10000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000002',true),
 ('10000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000002',true),
 ('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000003',false);
insert into sector6.home_source_refs values ('DEMO-A','10000000-0000-4000-8000-000000000001');
insert into sector6.charges(home_id,source_ref,concept,period,amount_cents)
 select id,'C1','mensualidad','2026-01-01',34000 from sector6.homes where house_number<>'DEMO C';
insert into sector6.payments(home_id,source_ref,paid_on,amount_cents,status)
 select id,'P1','2026-01-02',case when house_number='DEMO A' then 10000 else 34000 end,'confirmed' from sector6.homes where house_number<>'DEMO C';
insert into sector6.allocations(home_id,payment_id,charge_id,amount_cents)
 select p.home_id,p.id,c.id,case when p.amount_cents=10000 then 8000 else 34000 end from sector6.payments p join sector6.charges c using(home_id);
insert into sector6.historical_coverage(home_id,source_ref,charge_id,amount_cents)
 select home_id,'H1',id,20000 from sector6.charges where home_id='10000000-0000-4000-8000-000000000001';
insert into sector6.receipts(home_id,payment_id,folio,issued_on,status,source_ref)
 select home_id,id,'DEMO-'||id,'2026-01-02','issued','R1' from sector6.payments;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $$ begin
 if (select count(*) from sector6.resident_home_balances)<>1 or (select count(*) from sector6.resident_charge_balances)<>1 or (select count(*) from sector6.resident_receipt_eligibility)<>1 then raise exception 'view isolation failed';end if;
 if not exists(select 1 from sector6.resident_home_balances where charges_cents=34000 and confirmed_payments_cents=10000 and applied_cents=8000 and historical_coverage_cents=20000 and unapplied_cents=2000 and outstanding_cents=6000 and data_status='recorded') then raise exception 'financial totals incorrect';end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
do $$ begin
 if (select count(*) from sector6.resident_home_balances)<>2 or (select count(*) from sector6.resident_receipt_eligibility)<>1 then raise exception 'multi-home isolation failed';end if;
 if not exists(select 1 from sector6.resident_home_balances where home_id='10000000-0000-4000-8000-000000000003' and data_status='no_records') or not exists(select 1 from sector6.resident_home_balances where home_id='10000000-0000-4000-8000-000000000002' and outstanding_cents=0 and data_status='recorded') then raise exception 'empty versus settled confused';end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
do $$ begin
 if exists(select 1 from sector6.resident_home_balances) or exists(select 1 from sector6.resident_charge_balances) or exists(select 1 from sector6.resident_receipt_eligibility) then raise exception 'inactive user read';end if;
end $$;
select set_config('request.jwt.claim.sub','',true);
do $$ begin
 if exists(select 1 from sector6.resident_home_balances) then raise exception 'missing identity read';end if;
end $$;
reset role;
set local role anon;
do $$ begin
 begin
  perform 1 from sector6.resident_home_balances;
  raise exception 'anonymous view read';
 exception when insufficient_privilege then null;end;
end $$;
reset role;
-- Bad input from a privileged writer must be signaled, not clamped to zero.
savepoint invalid_ledger;
update sector6.allocations set amount_cents=11000 where home_id='10000000-0000-4000-8000-000000000001';
do $$ begin
 if not exists(select 1 from sector6.resident_home_balances where home_id='10000000-0000-4000-8000-000000000001' and data_status='review') then raise exception 'overallocated payment not flagged';end if;
end $$;
rollback to savepoint invalid_ledger;
select sector6.void_payment_v2('DEMO-VOID','DEMO-A','P1',10000,'2026-01-02');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $$ begin
 if not exists(select 1 from sector6.resident_home_balances where confirmed_payments_cents=0 and void_payments_cents=10000 and applied_cents=0 and historical_coverage_cents=20000 and outstanding_cents=14000) then raise exception 'void did not update balance';end if;
 if exists(select 1 from sector6.resident_receipt_eligibility) then raise exception 'void receipt eligible';end if;
end $$;
reset role;
rollback;
select 'PASS: invoker views, financial totals, empty ledger, isolation and cancellation' as result;
