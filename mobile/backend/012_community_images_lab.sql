-- Laboratory only: metadata for sanitized, verified private image objects.
-- This is NOT an upload endpoint or an object storage policy.
begin;
create table sector6.community_images(
 id uuid primary key,
 request_id uuid references sector6.requests(id),
 post_id uuid references sector6.community_posts(id),
 draft_revision integer,
 purpose text not null check(purpose in ('attachment','before','after')),
 mime_type text not null check(mime_type in ('image/jpeg','image/png')),
 byte_length integer not null check(byte_length between 1 and 5242880),
 sha256 text not null check(sha256 ~ '^[a-f0-9]{64}$'),
 created_at timestamptz not null default clock_timestamp(),
 check((request_id is not null and post_id is null and draft_revision is null and purpose='attachment')
 or (request_id is null and post_id is not null and draft_revision is not null and draft_revision>0 and purpose in ('before','after'))),
 foreign key(post_id,draft_revision) references sector6.community_post_history(post_id,revision)
);
create index community_images_request_idx on sector6.community_images(request_id);
create index community_images_post_idx on sector6.community_images(post_id,draft_revision);
alter table sector6.community_images enable row level security;
revoke all on sector6.community_images from public,anon,authenticated;
-- Neither hash nor object path is a resident-facing field.
grant select(id,request_id,post_id,draft_revision,purpose,mime_type,byte_length,created_at) on sector6.community_images to authenticated;
create policy own_request_images on sector6.community_images for select to authenticated
 using(request_id is not null and exists(select 1 from sector6.requests r where r.id=community_images.request_id));
-- Only images explicitly linked to the draft that was published. A new draft,
-- withdrawal or lost membership hides the previous images immediately.
create policy published_improvement_images on sector6.community_images for select to authenticated
 using(post_id is not null and exists(select 1 from sector6.community_posts p
 where p.id=community_images.post_id and p.kind='improvement' and p.state='published'
 and p.revision=community_images.draft_revision+1));
-- Trusted server ONLY: verify identity and live session, decode/re-encode image,
-- remove metadata, check byte limit and actual object hash BEFORE registration.
-- Never accept claimed hashes or paths from a resident. Six images per case/draft.
create function sector6.register_request_image_lab(p_actor uuid,p_request uuid,p_image uuid,p_mime text,p_bytes integer,p_sha text)
returns uuid language plpgsql volatile security invoker set search_path=pg_catalog as $$
declare r sector6.requests%rowtype; old_image sector6.community_images%rowtype;
begin
 if p_actor is null or p_request is null or p_image is null or p_mime is null or p_mime not in('image/jpeg','image/png')
 or p_bytes is null or p_bytes not between 1 and 5242880 or p_sha is null or p_sha !~ '^[a-f0-9]{64}$'
 then raise exception using errcode='22023',message='INVALID_IMAGE';end if;
 select * into r from sector6.requests where id=p_request for update;
 if not found or r.submitted_by is distinct from p_actor or r.status in('resolved','rejected') then
  raise exception using errcode='42501',message='IMAGE_ACCESS_DENIED';end if;
 perform 1 from sector6.memberships where home_id=r.home_id and user_id=p_actor and active for share;
 if not found then raise exception using errcode='42501',message='IMAGE_ACCESS_DENIED';end if;
 select * into old_image from sector6.community_images where id=p_image;
 if found then
  if old_image.request_id is distinct from p_request or old_image.mime_type is distinct from p_mime
  or old_image.byte_length is distinct from p_bytes or old_image.sha256 is distinct from p_sha then
   raise exception using errcode='23505',message='IMAGE_ID_CONFLICT';end if;
  return p_image;
 end if;
 if (select count(*) from sector6.community_images where request_id=p_request)>=6 then
  raise exception using errcode='22023',message='IMAGE_LIMIT';end if;
 insert into sector6.community_images(id,request_id,purpose,mime_type,byte_length,sha256)
 values(p_image,p_request,'attachment',p_mime,p_bytes,p_sha);
 insert into sector6.audit_log(actor_id,home_id,action,source_ref) values(p_actor,r.home_id,'request_image_registered',p_image::text);
 return p_image;
end$$;
create function sector6.register_improvement_image_lab(p_actor uuid,p_post uuid,p_revision integer,p_image uuid,p_purpose text,p_mime text,p_bytes integer,p_sha text)
returns uuid language plpgsql volatile security invoker set search_path=pg_catalog as $$
declare p sector6.community_posts%rowtype; old_image sector6.community_images%rowtype;
begin
 if p_actor is null or p_post is null or p_revision is null or p_revision<1 or p_image is null
 or p_purpose is null or p_purpose not in('before','after')
 or p_mime is null or p_mime not in('image/jpeg','image/png') or p_bytes is null or p_bytes not between 1 and 5242880
 or p_sha is null or p_sha !~ '^[a-f0-9]{64}$' then raise exception using errcode='22023',message='INVALID_IMAGE';end if;
 perform 1 from sector6.community_editors where user_id=p_actor and active for share;
 if not found then raise exception using errcode='42501',message='EDITOR_ACCESS_DENIED';end if;
 select * into p from sector6.community_posts where id=p_post for update;
 if not found or p.kind<>'improvement' or p.state<>'draft' or p.revision<>p_revision then
  raise exception using errcode='22023',message='POST_VERSION_CHANGED';end if;
 select * into old_image from sector6.community_images where id=p_image;
 if found then
  if old_image.post_id is distinct from p_post or old_image.draft_revision is distinct from p_revision
  or old_image.purpose is distinct from p_purpose or old_image.mime_type is distinct from p_mime
  or old_image.byte_length is distinct from p_bytes or old_image.sha256 is distinct from p_sha then
   raise exception using errcode='23505',message='IMAGE_ID_CONFLICT';end if;
  return p_image;
 end if;
 if (select count(*) from sector6.community_images where post_id=p_post and draft_revision=p_revision)>=6 then
  raise exception using errcode='22023',message='IMAGE_LIMIT';end if;
 insert into sector6.community_images(id,post_id,draft_revision,purpose,mime_type,byte_length,sha256)
 values(p_image,p_post,p_revision,p_purpose,p_mime,p_bytes,p_sha);
 insert into sector6.audit_log(actor_id,action,source_ref) values(p_actor,'improvement_image_registered',p_image::text);
 return p_image;
end$$;
revoke all on function sector6.register_request_image_lab(uuid,uuid,uuid,text,integer,text) from public,anon,authenticated;
revoke all on function sector6.register_improvement_image_lab(uuid,uuid,integer,uuid,text,text,integer,text) from public,anon,authenticated;
commit;
