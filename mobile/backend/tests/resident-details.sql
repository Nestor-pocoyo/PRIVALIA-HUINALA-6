\set ON_ERROR_STOP on
\ir ../007_resident_details.sql
begin;
insert into auth.users(id) values
 ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
insert into sector6.homes(id,street,house_number) values
 ('10000000-0000-4000-8000-000000000001','Synthetic A','DEMO A'),
 ('10000000-0000-4000-8000-000000000002','Synthetic B','DEMO B');
insert into sector6.memberships values
 ('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001',true),
 ('10000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000002',true);
insert into sector6.home_source_refs values ('DEMO-A','10000000-0000-4000-8000-000000000001');
insert into sector6.charges(home_id,source_ref,concept,period,amount_cents)
 select '10000000-0000-4000-8000-000000000001','C'||i,'mensualidad',make_date(2026,i,1),34000 from generate_series(1,7) i;
insert into sector6.charges(home_id,source_ref,concept,period,amount_cents)
 values ('10000000-0000-4000-8000-000000000002','C1','mensualidad','2026-01-01',34000);
insert into sector6.payments(home_id,source_ref,paid_on,amount_cents,status) values
 ('10000000-0000-4000-8000-000000000001','P1','2026-01-02',10000,'confirmed'),
 ('10000000-0000-4000-8000-000000000001','P2','2026-02-02',34000,'confirmed'),
 ('10000000-0000-4000-8000-000000000001','P3','2026-03-02',14000,'confirmed'),
 ('10000000-0000-4000-8000-000000000001','P4','2026-04-02',5000,'confirmed'),
 ('10000000-0000-4000-8000-000000000001','P5','2026-05-02',3000,'void'),
 ('10000000-0000-4000-8000-000000000002','P1','2026-01-02',34000,'confirmed');
insert into sector6.allocations(home_id,payment_id,charge_id,amount_cents)
 select p.home_id,p.id,c.id,v.cents from (values ('P1','C1',8000),('P2','C2',34000),('P3','C4',14000),('P4','C6',3000)) v(p_ref,c_ref,cents)
 join sector6.payments p on p.source_ref=v.p_ref and p.home_id='10000000-0000-4000-8000-000000000001'
 join sector6.charges c on c.source_ref=v.c_ref and c.home_id=p.home_id;
insert into sector6.historical_coverage(home_id,source_ref,charge_id,amount_cents)
 select c.home_id,'H-'||c.source_ref,c.id,v.cents from (values ('C3',34000),('C4',20000),('C5',10000),('C6',10000)) v(c_ref,cents)
 join sector6.charges c on c.source_ref=v.c_ref and c.home_id='10000000-0000-4000-8000-000000000001';
insert into sector6.receipts(home_id,payment_id,folio,issued_on,status,source_ref)
 select home_id,id,'DEMO-'||id,paid_on,case when status='void' then 'void' else 'issued' end,'R-'||source_ref from sector6.payments;
insert into sector6.receipt_pdf_manifest(receipt_id,object_key,sha256,byte_length)
 select id,'receipts/'||id||'.pdf',repeat('a',64),100 from sector6.receipts where home_id='10000000-0000-4000-8000-000000000001' and source_ref='R-P1';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $$ begin
 if (select count(*) from sector6.resident_monthly_detail)<>7 then raise exception 'monthly isolation';end if;
 if (select array_agg(coverage_status order by period) from sector6.resident_monthly_detail) is distinct from array['partial_payment','paid','historical','mixed','partial_historical','partial_mixed','unpaid'] then raise exception 'monthly classification';end if;
 if not exists(select 1 from sector6.resident_monthly_detail where period='2026-01-01' and applied_cents=8000 and outstanding_cents=26000) then raise exception 'partial amount';end if;
 if not exists(select 1 from sector6.resident_monthly_detail where period='2026-03-01' and applied_cents=0 and historical_coverage_cents=34000 and outstanding_cents=0) then raise exception 'historical amount';end if;
 if not exists(select 1 from sector6.resident_payment_detail where amount_cents=10000 and applied_cents=8000 and unapplied_cents=2000 and application_status='partially_applied') then raise exception 'unapplied amount';end if;
 if (select count(*) from sector6.resident_receipt_eligibility)<>4 then raise exception 'eligible receipt count';end if;
 begin
  perform 1 from sector6.receipt_pdf_manifest;
  raise exception 'private manifest exposed';
 exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
do $$ begin
 if (select count(*) from sector6.resident_monthly_detail)<>1 or (select count(*) from sector6.resident_payment_detail)<>1 or (select count(*) from sector6.resident_receipt_eligibility)<>1 then raise exception 'cross-home leak';end if;
end $$;
reset role;
select sector6.void_payment_v2('DEMO-VOID','DEMO-A','P1',10000,'2026-01-02');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $$ begin
 if not exists(select 1 from sector6.resident_monthly_detail where period='2026-01-01' and coverage_status='unpaid' and outstanding_cents=34000) then raise exception 'void balance';end if;
 if (select count(*) from sector6.resident_receipt_eligibility)<>3 then raise exception 'void receipt eligible';end if;
end $$;
reset role;
update sector6.memberships set active=false where user_id='00000000-0000-4000-8000-000000000001';
set local role authenticated;
do $$ begin
 if exists(select 1 from sector6.resident_monthly_detail) or exists(select 1 from sector6.resident_payment_detail) or exists(select 1 from sector6.resident_receipt_eligibility) then raise exception 'revoked member leak';end if;
end $$;
reset role;
rollback;
select 'PASS: partials, historical coverage, receipt eligibility, cancellation and revoked membership' as result;
