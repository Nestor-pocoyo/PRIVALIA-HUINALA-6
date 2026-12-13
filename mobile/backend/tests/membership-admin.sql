\set ON_ERROR_STOP on
\ir ../015_membership_admin_lab.sql
begin;
insert into auth.users(id)
 select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid from generate_series(9201,9206) n;
insert into sector6.homes(id,street,house_number)
 select ('10000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'Synthetic admin',n::text from generate_series(9201,9203) n;
insert into sector6.membership_admins values('00000000-0000-4000-8000-000000009201',true);
insert into sector6.community_staff values('00000000-0000-4000-8000-000000009206',true);
do $$
declare
 a uuid:='00000000-0000-4000-8000-000000009201';
 b uuid:='00000000-0000-4000-8000-000000009202';
 c uuid:='00000000-0000-4000-8000-000000009203';
 d uuid:='00000000-0000-4000-8000-000000009204';
 h1 uuid:='10000000-0000-4000-8000-000000009201';
 h2 uuid:='10000000-0000-4000-8000-000000009202';
 h3 uuid:='10000000-0000-4000-8000-000000009203';
 op uuid:=gen_random_uuid();
begin
 begin
  perform sector6.manage_membership_lab('00000000-0000-4000-8000-000000009206',gen_random_uuid(),h1,b,true);
  raise exception 'ordinary staff permitted';
 exception when insufficient_privilege then null; end;
 if sector6.manage_membership_lab(a,op,h1,b,true)<>'activated' then raise exception 'activation failed';end if;
 if sector6.manage_membership_lab(a,op,h1,b,true)<>'replayed' then raise exception 'replay not detected';end if;
 if (select count(*) from sector6.membership_operations where operation_id=op)<>1 then raise exception 'duplicate ledger';end if;
 if (select count(*) from sector6.audit_log where source_ref=op::text)<>1 then raise exception 'duplicate audit';end if;
 begin
  perform sector6.manage_membership_lab(a,op,h1,c,true);
  raise exception 'operation collision allowed';
 exception when unique_violation then null;end;
 if sector6.manage_membership_lab(a,gen_random_uuid(),h1,c,true)<>'activated' then raise exception 'second resident failed';end if;
 if sector6.manage_membership_lab(a,gen_random_uuid(),h2,b,true)<>'activated' then raise exception 'second home failed';end if;
 begin
  perform sector6.manage_membership_lab(a,gen_random_uuid(),h1,d,true);
  raise exception 'third resident allowed';
 exception when check_violation then if sqlerrm<>'HOME_MEMBERSHIP_LIMIT' then raise;end if;end;
 begin
  perform sector6.manage_membership_lab(a,gen_random_uuid(),h3,b,true);
  raise exception 'third home allowed';
 exception when check_violation then if sqlerrm<>'USER_MEMBERSHIP_LIMIT' then raise;end if;end;
 if sector6.manage_membership_lab(a,gen_random_uuid(),h1,b,false)<>'revoked' then raise exception 'revocation failed';end if;
 if sector6.manage_membership_lab(a,op,h1,b,true)<>'replayed' then raise exception 'old operation not recognized';end if;
 if exists(select 1 from sector6.memberships where home_id=h1 and user_id=b and active) then raise exception 'replay reactivated membership';end if;
 if sector6.manage_membership_lab(a,gen_random_uuid(),h1,d,true)<>'activated' then raise exception 'released slot not reused';end if;
 if sector6.manage_membership_lab(a,gen_random_uuid(),h3,b,true)<>'activated' then raise exception 'released account slot not reused';end if;
 update sector6.membership_admins set active=false where user_id=a;
 begin
  perform sector6.manage_membership_lab(a,gen_random_uuid(),h2,b,false);
  raise exception 'revoked administrator permitted';
 exception when insufficient_privilege then null;end;
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009202',true);
do $$begin
 if (select count(*) from sector6.homes)<>2 then raise exception 'resident access mismatch';end if;
 begin
  perform sector6.manage_membership_lab(gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),true);
  raise exception 'direct resident call allowed';
 exception when insufficient_privilege then null;end;
 begin
  perform 1 from sector6.membership_operations;
  raise exception 'resident audit access allowed';
 exception when insufficient_privilege then null;end;
end$$;
reset role;
set local role anon;
do $$begin
 begin
  perform sector6.manage_membership_lab(gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),true);
  raise exception 'anonymous call allowed';
 exception when insufficient_privilege then null;end;
end$$;
reset role;
rollback;
select 'PASS: membership administration, permissions, limits, replay and revocation' as result;

-- Integration: actual lab membership procedure -> resident financial RLS.
-- Synthetic records only; no real Auth JWT or hosted service in this test.
begin;
insert into auth.users(id) values
 ('00000000-0000-4000-8000-000000009301'),
 ('00000000-0000-4000-8000-000000009302'),
 ('00000000-0000-4000-8000-000000009303');
insert into sector6.homes(id,street,house_number) values
 ('10000000-0000-4000-8000-000000009301','Synthetic integration','A'),
 ('10000000-0000-4000-8000-000000009302','Synthetic integration','B');
insert into sector6.membership_admins values('00000000-0000-4000-8000-000000009301',true);
insert into sector6.charges(home_id,source_ref,concept,period,amount_cents)
 select id,'LAB-C1','mensualidad','2026-01-01',34000 from sector6.homes where street='Synthetic integration';
insert into sector6.payments(home_id,source_ref,paid_on,amount_cents,status)
 select id,'LAB-P1','2026-01-02',case when house_number='A' then 10000 else 34000 end,'confirmed'
 from sector6.homes where street='Synthetic integration';
insert into sector6.allocations(home_id,payment_id,charge_id,amount_cents)
 select p.home_id,p.id,c.id,p.amount_cents from sector6.payments p join sector6.charges c using(home_id)
 where p.source_ref='LAB-P1' and c.source_ref='LAB-C1';
insert into sector6.receipts(home_id,payment_id,folio,issued_on,status,source_ref)
 select home_id,id,'LAB-'||id,'2026-01-02','issued','LAB-R1' from sector6.payments where source_ref='LAB-P1';

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009302',true);
do $$begin
 if exists(select 1 from sector6.resident_home_balances) or
    exists(select 1 from sector6.resident_payment_detail) or
    exists(select 1 from sector6.resident_receipt_eligibility)
 then raise exception 'unassigned resident can read ledger';end if;
end$$;
reset role;

select sector6.manage_membership_lab('00000000-0000-4000-8000-000000009301',gen_random_uuid(),
 '10000000-0000-4000-8000-000000009301','00000000-0000-4000-8000-000000009302',true);
select sector6.manage_membership_lab('00000000-0000-4000-8000-000000009301',gen_random_uuid(),
 '10000000-0000-4000-8000-000000009302','00000000-0000-4000-8000-000000009302',true);
select sector6.manage_membership_lab('00000000-0000-4000-8000-000000009301',gen_random_uuid(),
 '10000000-0000-4000-8000-000000009301','00000000-0000-4000-8000-000000009303',true);

set local role authenticated;
do $$begin
 if (select count(*) from sector6.resident_home_balances)<>2 or
    (select count(*) from sector6.resident_payment_detail)<>2 or
    (select count(*) from sector6.resident_receipt_eligibility)<>2 or
    not exists(select 1 from sector6.resident_home_balances
     where home_id='10000000-0000-4000-8000-000000009301' and outstanding_cents=24000 and data_status='recorded')
 then raise exception 'activated resident ledger mismatch';end if;
end$$;
reset role;

select sector6.manage_membership_lab('00000000-0000-4000-8000-000000009301',gen_random_uuid(),
 '10000000-0000-4000-8000-000000009301','00000000-0000-4000-8000-000000009302',false);
set local role authenticated;
do $$begin
 if (select count(*) from sector6.resident_home_balances)<>1 or
    not exists(select 1 from sector6.resident_home_balances
     where home_id='10000000-0000-4000-8000-000000009302' and outstanding_cents=0 and data_status='recorded') or
    (select count(*) from sector6.resident_payment_detail)<>1 or
    (select count(*) from sector6.resident_receipt_eligibility)<>1 or
    exists(select 1 from sector6.resident_payment_detail where home_id='10000000-0000-4000-8000-000000009301') or
    exists(select 1 from sector6.resident_receipt_eligibility where home_id='10000000-0000-4000-8000-000000009301')
 then raise exception 'revocation did not isolate ledger';end if;
end$$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009303',true);
do $$begin
 if (select count(*) from sector6.resident_home_balances)<>1 or
    not exists(select 1 from sector6.resident_home_balances
     where home_id='10000000-0000-4000-8000-000000009301' and outstanding_cents=24000) or
    (select count(*) from sector6.resident_receipt_eligibility)<>1
 then raise exception 'revocation incorrectly affected co-resident';end if;
end$$;
reset role;

select sector6.manage_membership_lab('00000000-0000-4000-8000-000000009301',gen_random_uuid(),
 '10000000-0000-4000-8000-000000009301','00000000-0000-4000-8000-000000009302',true);
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009302',true);
do $$begin
 if (select count(*) from sector6.resident_home_balances)<>2 or
    (select count(*) from sector6.resident_payment_detail)<>2 or
    (select count(*) from sector6.resident_receipt_eligibility)<>2
 then raise exception 'reactivated resident ledger mismatch';end if;
end$$;
reset role;
rollback;
select 'PASS: membership administration integrated with financial read policies' as result;
