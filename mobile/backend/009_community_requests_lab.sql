-- Laboratory only. Shared workflow for individual requests and private community proposals.
-- No hosted migration or server role provisioning. All calls from a trusted future backend.
begin;
alter table sector6.requests drop constraint requests_kind_check;
alter table sector6.requests add check(kind in ('payment_clarification','receipt','access_card','other','dwelling','regularization','proposal_idea','proposal_complaint','proposal_maintenance','proposal_security'));
alter table sector6.requests drop constraint requests_status_check;
alter table sector6.requests add check(status in ('pending','reviewing','in_progress','resolved','rejected'));
create table sector6.request_details(
 request_id uuid primary key references sector6.requests(id),
 title text not null check(length(btrim(title)) between 1 and 120),
 description text not null check(length(btrim(description)) between 1 and 3000)
);
create table sector6.community_staff(
 user_id uuid primary key references auth.users(id) on delete cascade,
 active boolean not null default false
);
create table sector6.request_updates(
 id uuid primary key default gen_random_uuid(),
 request_id uuid not null references sector6.requests(id),
 actor_id uuid references auth.users(id) on delete set null,
 prior_status text not null check(prior_status in ('pending','reviewing','in_progress','resolved','rejected')),
 next_status text not null check(next_status in ('pending','reviewing','in_progress','resolved','rejected')),
 response text not null check(length(btrim(response)) between 1 and 3000),
 created_at timestamptz not null default clock_timestamp()
);
create index request_updates_case_idx on sector6.request_updates(request_id,created_at);
alter table sector6.request_details enable row level security;
alter table sector6.community_staff enable row level security;
alter table sector6.request_updates enable row level security;
revoke all on sector6.request_details,sector6.community_staff,sector6.request_updates from public,anon,authenticated;
grant select(request_id,title,description) on sector6.request_details to authenticated;
grant select(id,request_id,prior_status,next_status,response,created_at) on sector6.request_updates to authenticated;
-- RLS on requests already limits reads to the submitting user with active membership.
create policy own_request_details on sector6.request_details for select to authenticated
 using(exists(select 1 from sector6.requests r where r.id=request_details.request_id));
create policy own_request_updates on sector6.request_updates for select to authenticated
 using(exists(select 1 from sector6.requests r where r.id=request_updates.request_id));
-- p_actor is derived ONLY from a verified server-side identity, never from request body.
-- No API role is allowed to invoke these functions.
create function sector6.submit_request_lab(p_actor uuid,p_home uuid,p_id uuid,p_kind text,p_title text,p_description text)
returns uuid language plpgsql volatile security invoker set search_path=pg_catalog as $$
declare existing sector6.requests%rowtype; details sector6.request_details%rowtype;
begin
 if p_actor is null or p_home is null or p_id is null or p_kind is null or p_kind not in
 ('payment_clarification','receipt','access_card','other','dwelling','regularization','proposal_idea','proposal_complaint','proposal_maintenance','proposal_security')
 or p_title is null or length(btrim(p_title)) not between 1 and 120 or length(p_title)>120
 or p_description is null or length(btrim(p_description)) not between 1 and 3000 or length(p_description)>3000 then
  raise exception using errcode='22023',message='INVALID_REQUEST';end if;
 -- Lock the membership against concurrent revocation; only own active membership.
 perform 1 from sector6.memberships where home_id=p_home and user_id=p_actor and active for share;
 if not found then raise exception using errcode='42501',message='REQUEST_ACCESS_DENIED';end if;
 insert into sector6.requests(id,home_id,submitted_by,kind) values(p_id,p_home,p_actor,p_kind)
 on conflict(id) do nothing;
 if found then
  insert into sector6.request_details values(p_id,btrim(p_title),btrim(p_description));
  insert into sector6.audit_log(actor_id,home_id,action,source_ref) values(p_actor,p_home,'request_submitted',p_id::text);
  return p_id;
 end if;
 select * into existing from sector6.requests where id=p_id;
 select * into details from sector6.request_details where request_id=p_id;
 if existing.home_id is distinct from p_home or existing.submitted_by is distinct from p_actor
 or existing.kind is distinct from p_kind or details.title is distinct from btrim(p_title)
 or details.description is distinct from btrim(p_description) then
  raise exception using errcode='23505',message='REQUEST_ID_CONFLICT';end if;
 return p_id;
end$$;
create function sector6.advance_request_lab(p_actor uuid,p_id uuid,p_expected text,p_next text,p_response text)
returns uuid language plpgsql volatile security invoker set search_path=pg_catalog as $$
declare r sector6.requests%rowtype; event_id uuid;
begin
 if p_actor is null or p_id is null or p_expected is null or p_next is null
 or p_response is null or length(btrim(p_response)) not between 1 and 3000 or length(p_response)>3000 then
  raise exception using errcode='22023',message='INVALID_UPDATE';end if;
 perform 1 from sector6.community_staff where user_id=p_actor and active for share;
 if not found then raise exception using errcode='42501',message='STAFF_ACCESS_DENIED';end if;
 select * into r from sector6.requests where id=p_id for update;
 if not found or r.status<>p_expected then raise exception using errcode='22023',message='REQUEST_STATE_CHANGED';end if;
 if not ((p_expected='pending' and p_next in ('reviewing','rejected'))
 or (p_expected='reviewing' and p_next in ('in_progress','resolved','rejected'))
 or (p_expected='in_progress' and p_next in ('resolved','rejected'))) then
  raise exception using errcode='22023',message='INVALID_TRANSITION';end if;
 update sector6.requests set status=p_next where id=p_id;
 insert into sector6.request_updates(request_id,actor_id,prior_status,next_status,response)
 values(p_id,p_actor,p_expected,p_next,btrim(p_response)) returning id into event_id;
 insert into sector6.audit_log(actor_id,home_id,action,source_ref) values(p_actor,r.home_id,'request_status_changed',event_id::text);
 return event_id;
end$$;
revoke all on function sector6.submit_request_lab(uuid,uuid,uuid,text,text,text) from public,anon,authenticated;
revoke all on function sector6.advance_request_lab(uuid,uuid,text,text,text) from public,anon,authenticated;
commit;
