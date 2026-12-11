-- Laboratory-only read model for the administration panel. No financial data.
begin;
-- Supervisors explicitly provisioned separately from ordinary assigned staff.
create table sector6.community_supervisors(
 user_id uuid primary key references sector6.community_staff(user_id),
 active boolean not null default false
);
alter table sector6.community_supervisors enable row level security;
revoke all on sector6.community_supervisors from public,anon,authenticated;
-- Explicit trusted identity, never a caller-supplied actor. Bounded keyset pagination.
create function sector6.admin_request_queue_lab(p_actor uuid,p_limit integer,p_before timestamptz,p_before_id uuid)
returns table(request_id uuid,home_id uuid,kind text,status text,title text,created_at timestamptz,assigned_to uuid)
language plpgsql stable security invoker set search_path=pg_catalog as $$
declare supervisor boolean;
begin
 if p_actor is null or p_limit is null or p_limit not between 1 and 100 or (p_before is null)<>(p_before_id is null)
 then raise exception using errcode='22023',message='INVALID_QUEUE';end if;
 if not exists(select 1 from sector6.community_staff s where s.user_id=p_actor and s.active)
 then raise exception using errcode='42501',message='STAFF_ACCESS_DENIED';end if;
 select exists(select 1 from sector6.community_supervisors s where s.user_id=p_actor and s.active) into supervisor;
 return query select r.id,r.home_id,r.kind,r.status,d.title,r.created_at,a.assigned_to
 from sector6.requests r join sector6.request_details d on d.request_id=r.id
 left join sector6.request_assignments a on a.request_id=r.id
 where (supervisor or a.assigned_to=p_actor)
 and (p_before is null or (r.created_at,r.id)<(p_before,p_before_id))
 order by r.created_at desc,r.id desc limit p_limit;
end$$;
create function sector6.admin_request_detail_lab(p_actor uuid,p_request uuid)
returns jsonb language plpgsql stable security invoker set search_path=pg_catalog as $$
declare result jsonb;
begin
 if p_actor is null or p_request is null then raise exception using errcode='22023',message='INVALID_REQUEST';end if;
 if not exists(select 1 from sector6.community_staff s where s.user_id=p_actor and s.active)
 then raise exception using errcode='42501',message='STAFF_ACCESS_DENIED';end if;
 select jsonb_build_object('request_id',r.id,'home_id',r.home_id,'kind',r.kind,'status',r.status,'title',d.title,'description',d.description,'created_at',r.created_at,'assigned_to',a.assigned_to)
 into result from sector6.requests r join sector6.request_details d on d.request_id=r.id
 left join sector6.request_assignments a on a.request_id=r.id
 where r.id=p_request and (a.assigned_to=p_actor or exists(select 1 from sector6.community_supervisors s where s.user_id=p_actor and s.active));
 return result;
end$$;
revoke all on function sector6.admin_request_queue_lab(uuid,integer,timestamptz,uuid) from public,anon,authenticated;
revoke all on function sector6.admin_request_detail_lab(uuid,uuid) from public,anon,authenticated;
commit;
