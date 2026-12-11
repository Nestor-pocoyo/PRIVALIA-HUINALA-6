-- Laboratory only. Publicaciones for residents; never expose drafts or financial records.
begin;
-- Editorial permission is separate from request handling staff.
create table sector6.community_editors(
 user_id uuid primary key references auth.users(id) on delete cascade,
 active boolean not null default false
);
create table sector6.community_posts(
 id uuid primary key,
 kind text not null check(kind in ('notice','improvement')),
 title text not null check(length(btrim(title)) between 1 and 120 and length(title)<=120),
 description text not null check(length(btrim(description)) between 1 and 4000 and length(description)<=4000),
 work_status text check(work_status in ('planned','in_progress','completed')),
 start_on date,
 end_on date,
 approved_investment_cents bigint check(approved_investment_cents between 0 and 100000000000),
 state text not null check(state in ('draft','published','withdrawn')),
 revision integer not null check(revision>0),
 published_at timestamptz,
 updated_at timestamptz not null default clock_timestamp(),
 check(start_on is null or isfinite(start_on)),
 check(end_on is null or isfinite(end_on)),
 check(end_on is null or (start_on is not null and end_on>=start_on)),
 check((kind='notice' and work_status is null and start_on is null and end_on is null and approved_investment_cents is null)
    or (kind='improvement' and work_status is not null)),
 check(work_status is distinct from 'completed' or (start_on is not null and end_on is not null)),
 check(state<>'published' or published_at is not null)
);
create table sector6.community_post_history(
 post_id uuid not null references sector6.community_posts(id),
 revision integer not null,
 editor_id uuid,
 snapshot jsonb not null,
 created_at timestamptz not null default clock_timestamp(),
 primary key(post_id,revision)
);
create index community_posts_feed_idx on sector6.community_posts(published_at desc,id) where state='published';
alter table sector6.community_editors enable row level security;
alter table sector6.community_posts enable row level security;
alter table sector6.community_post_history enable row level security;
revoke all on sector6.community_editors,sector6.community_posts,sector6.community_post_history from public,anon,authenticated;
grant select(id,kind,title,description,work_status,start_on,end_on,approved_investment_cents,state,revision,published_at,updated_at) on sector6.community_posts to authenticated;
create policy resident_published_posts on sector6.community_posts for select to authenticated
 using(state='published' and exists(select 1 from sector6.memberships m where m.user_id=(select auth.uid()) and m.active));
-- Trusted backend derives p_actor from verified identity; no direct API execution.
-- Expected revision 0 creates draft; edits require exact revision. Investment is omitted
-- unless explicit editorial approval is provided on every save; no ledger access.
create function sector6.save_community_post_lab(
 p_actor uuid,p_id uuid,p_expected integer,p_kind text,p_title text,p_description text,
 p_work_status text,p_start date,p_end date,p_investment bigint,p_investment_approved boolean
) returns integer language plpgsql volatile security invoker set search_path=pg_catalog as $$
declare old_row sector6.community_posts%rowtype; new_row sector6.community_posts%rowtype;
begin
 if p_actor is null or p_id is null or p_expected is null or p_expected<0
 or p_kind is null or p_kind not in('notice','improvement')
 or p_title is null or p_description is null
 or (p_investment is not null and p_investment_approved is distinct from true)
 then raise exception using errcode='22023',message='INVALID_POST';end if;
 perform 1 from sector6.community_editors where user_id=p_actor and active for share;
 if not found then raise exception using errcode='42501',message='EDITOR_ACCESS_DENIED';end if;
 if p_expected=0 then
  insert into sector6.community_posts(id,kind,title,description,work_status,start_on,end_on,approved_investment_cents,state,revision)
  values(p_id,p_kind,btrim(p_title),btrim(p_description),p_work_status,p_start,p_end,p_investment,'draft',1)
  returning * into new_row;
 else
  select * into old_row from sector6.community_posts where id=p_id for update;
  if not found or old_row.revision<>p_expected or old_row.state='withdrawn' or old_row.kind<>p_kind then
   raise exception using errcode='22023',message='POST_VERSION_CHANGED';end if;
  -- A published post remains visible only until edited; edited text returns to draft.
  update sector6.community_posts set title=btrim(p_title),description=btrim(p_description),
   work_status=p_work_status,start_on=p_start,end_on=p_end,approved_investment_cents=p_investment,
   state='draft',published_at=null,revision=revision+1,updated_at=clock_timestamp()
   where id=p_id returning * into new_row;
 end if;
 insert into sector6.community_post_history(post_id,revision,editor_id,snapshot)
 values(p_id,new_row.revision,p_actor,to_jsonb(new_row));
 insert into sector6.audit_log(actor_id,action,source_ref) values(p_actor,'community_post_saved',p_id::text);
 return new_row.revision;
end$$;
create function sector6.change_community_post_state_lab(p_actor uuid,p_id uuid,p_expected integer,p_next text)
returns integer language plpgsql volatile security invoker set search_path=pg_catalog as $$
declare old_row sector6.community_posts%rowtype; new_row sector6.community_posts%rowtype;
begin
 if p_actor is null or p_id is null or p_expected is null or p_expected<1 or p_next is null
 then raise exception using errcode='22023',message='INVALID_POST_ACTION';end if;
 perform 1 from sector6.community_editors where user_id=p_actor and active for share;
 if not found then raise exception using errcode='42501',message='EDITOR_ACCESS_DENIED';end if;
 select * into old_row from sector6.community_posts where id=p_id for update;
 if not found or old_row.revision<>p_expected then raise exception using errcode='22023',message='POST_VERSION_CHANGED';end if;
 if not ((old_row.state='draft' and p_next='published') or (old_row.state in('draft','published') and p_next='withdrawn'))
 then raise exception using errcode='22023',message='INVALID_POST_TRANSITION';end if;
 update sector6.community_posts set state=p_next,
  published_at=case when p_next='published' then clock_timestamp() else published_at end,
  revision=revision+1,updated_at=clock_timestamp() where id=p_id returning * into new_row;
 insert into sector6.community_post_history(post_id,revision,editor_id,snapshot) values(p_id,new_row.revision,p_actor,to_jsonb(new_row));
 insert into sector6.audit_log(actor_id,action,source_ref) values(p_actor,'community_post_'||p_next,p_id::text);
 return new_row.revision;
end$$;
revoke all on function sector6.save_community_post_lab(uuid,uuid,integer,text,text,text,text,date,date,bigint,boolean) from public,anon,authenticated;
revoke all on function sector6.change_community_post_state_lab(uuid,uuid,integer,text) from public,anon,authenticated;
commit;
