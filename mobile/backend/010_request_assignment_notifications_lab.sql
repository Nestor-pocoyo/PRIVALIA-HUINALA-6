-- Lab only, after 009. No hosted changes, no push delivery.
begin;
create table sector6.request_assignments(
 request_id uuid primary key references sector6.requests(id),
 assigned_to uuid not null references sector6.community_staff(user_id),
 assigned_by uuid not null references sector6.community_staff(user_id),
 assigned_at timestamptz not null default clock_timestamp()
);
create table sector6.request_assignment_history(
 id uuid primary key default gen_random_uuid(),
 request_id uuid not null references sector6.requests(id),
 prior_assignee uuid,
 next_assignee uuid not null,
 assigned_by uuid not null,
 created_at timestamptz not null default clock_timestamp()
);
-- Composite reference prevents a notification from referring to a different request.
alter table sector6.request_updates add unique(id,request_id);
create table sector6.request_notifications(
 event_id uuid primary key,
 request_id uuid not null references sector6.requests(id),
 recipient_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default clock_timestamp(),
 read_at timestamptz,
 foreign key(event_id,request_id) references sector6.request_updates(id,request_id)
);
create index request_notification_recipient_idx on sector6.request_notifications(recipient_id,created_at desc);
alter table sector6.request_assignments enable row level security;
alter table sector6.request_assignment_history enable row level security;
alter table sector6.request_notifications enable row level security;
revoke all on sector6.request_assignments,sector6.request_assignment_history,sector6.request_notifications from public,anon,authenticated;
grant select(event_id,request_id,created_at,read_at) on sector6.request_notifications to authenticated;
create policy own_request_notifications on sector6.request_notifications for select to authenticated
 using(recipient_id=(select auth.uid()) and exists(select 1 from sector6.requests r where r.id=request_notifications.request_id));
-- Staff identity comes exclusively from the verified server. No direct API calls.
-- Compare expected assignee under request lock to avoid overwriting concurrent work.
create function sector6.assign_request_lab(p_actor uuid,p_request uuid,p_expected uuid,p_assignee uuid)
returns uuid language plpgsql volatile security invoker set search_path=pg_catalog as $$
declare r sector6.requests%rowtype; previous uuid; n integer; event_id uuid;
begin
 if p_actor is null or p_request is null or p_assignee is null then
  raise exception using errcode='22023',message='INVALID_ASSIGNMENT';end if;
 -- Lock both active staff rows in a deterministic order.
 perform 1 from sector6.community_staff where user_id in(p_actor,p_assignee) and active order by user_id for share;
 get diagnostics n=row_count;
 if (p_actor=p_assignee and n<>1) or (p_actor<>p_assignee and n<>2) then
  raise exception using errcode='42501',message='STAFF_ACCESS_DENIED';end if;
 select * into r from sector6.requests where id=p_request for update;
 if not found or r.status in('resolved','rejected') then
  raise exception using errcode='22023',message='REQUEST_UNAVAILABLE';end if;
 select assigned_to into previous from sector6.request_assignments where request_id=p_request;
 if previous is distinct from p_expected then raise exception using errcode='22023',message='ASSIGNMENT_CHANGED';end if;
 if previous=p_assignee then return p_request;end if;
 insert into sector6.request_assignments(request_id,assigned_to,assigned_by)
 values(p_request,p_assignee,p_actor)
 on conflict(request_id) do update set assigned_to=excluded.assigned_to,assigned_by=excluded.assigned_by,assigned_at=clock_timestamp();
 insert into sector6.request_assignment_history(request_id,prior_assignee,next_assignee,assigned_by)
 values(p_request,previous,p_assignee,p_actor) returning id into event_id;
 insert into sector6.audit_log(actor_id,home_id,action,source_ref) values(p_actor,r.home_id,'request_assigned',event_id::text);
 return p_request;
end$$;
create or replace function sector6.advance_request_lab(p_actor uuid,p_id uuid,p_expected text,p_next text,p_response text)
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
 if not exists(select 1 from sector6.request_assignments a where a.request_id=p_id and a.assigned_to=p_actor) then
  raise exception using errcode='42501',message='REQUEST_ASSIGNMENT_REQUIRED';end if;
 if not ((p_expected='pending' and p_next in ('reviewing','rejected'))
 or (p_expected='reviewing' and p_next in ('in_progress','resolved','rejected'))
 or (p_expected='in_progress' and p_next in ('resolved','rejected'))) then
  raise exception using errcode='22023',message='INVALID_TRANSITION';end if;
 update sector6.requests set status=p_next where id=p_id;
 insert into sector6.request_updates(request_id,actor_id,prior_status,next_status,response)
 values(p_id,p_actor,p_expected,p_next,btrim(p_response)) returning id into event_id;
 if r.submitted_by is not null then
  insert into sector6.request_notifications(event_id,request_id,recipient_id)
  values(event_id,p_id,r.submitted_by);
 end if;
 insert into sector6.audit_log(actor_id,home_id,action,source_ref) values(p_actor,r.home_id,'request_status_changed',event_id::text);
 return event_id;
end$$;

-- Acknowledge only the caller's notification, with active membership.
create function sector6.read_request_notification_lab(p_actor uuid,p_event uuid)
returns boolean language plpgsql volatile security invoker set search_path=pg_catalog as $$
begin
 if p_actor is null or p_event is null then raise exception using errcode='22023',message='INVALID_NOTIFICATION';end if;
 perform 1 from sector6.request_notifications n
 join sector6.requests r on r.id=n.request_id
 join sector6.memberships m on m.home_id=r.home_id and m.user_id=p_actor
 where n.event_id=p_event and n.recipient_id=p_actor and r.submitted_by=p_actor and m.active for share of m;
 if not found then raise exception using errcode='42501',message='NOTIFICATION_UNAVAILABLE';end if;
 update sector6.request_notifications set read_at=coalesce(read_at,clock_timestamp()) where event_id=p_event and recipient_id=p_actor;
 return found;
end$$;
revoke all on function sector6.assign_request_lab(uuid,uuid,uuid,uuid) from public,anon,authenticated;
revoke all on function sector6.advance_request_lab(uuid,uuid,text,text,text) from public,anon,authenticated;
revoke all on function sector6.read_request_notification_lab(uuid,uuid) from public,anon,authenticated;
commit;
