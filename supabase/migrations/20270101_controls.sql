-- Apply after provenance. A workspace has one owner/admin. Membership grants read access.
begin;
create table if not exists public.workspace_members(
 workspace_id uuid references public.workspaces on delete cascade,
 member_id uuid references auth.users on delete cascade,
 role text not null check(role in ('reviewer','requester')),
 primary key(workspace_id,member_id)
);
alter table public.workspace_members enable row level security;
create or replace function public.desk_role(w uuid) returns text
language sql stable security definer set search_path='' as $$
 select case when s.user_id=auth.uid() then 'admin' else m.role end
 from public.workspaces s left join public.workspace_members m on m.workspace_id=s.id and m.member_id=auth.uid()
 where s.id=w
$$;
drop policy if exists membership on public.workspace_members;
create policy membership on public.workspace_members for all using (public.desk_role(workspace_id)='admin')
 with check(public.desk_role(workspace_id)='admin' and member_id<>auth.uid());
drop policy if exists own_membership on public.workspace_members;
create policy own_membership on public.workspace_members for select using(member_id=auth.uid());
drop policy if exists shared_workspace on public.workspaces;
create policy shared_workspace on public.workspaces for select using(public.desk_role(id) is not null);

alter table public.documents add column if not exists record_id uuid,
 add column if not exists revision int not null default 1 check(revision>0),
 add column if not exists effective_on date not null default current_date,
 add column if not exists ends_on date,
 add column if not exists collection text not null default 'General',
 add column if not exists revoked_at timestamptz;
update public.documents set record_id=id where record_id is null;
alter table public.documents alter column record_id set not null;
create unique index if not exists record_revision on public.documents(workspace_id,record_id,revision);

alter table public.conversations add column if not exists retired boolean not null default false;
create or replace function public.guard_version() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='INSERT' then
   new.record_id:=coalesce(new.record_id,new.id);
   if new.record_id<>new.id then
     select max(revision)+1 into new.revision from public.documents where workspace_id=new.workspace_id and record_id=new.record_id;
     if new.revision is null then raise exception 'Unknown record'; end if;
   end if;
   return new;
 end if;
 if tg_op='UPDATE' then
   if (old.id,old.record_id,old.revision,old.workspace_id,old.effective_on,old.name,old.file_path,old.user_id)
     is distinct from (new.id,new.record_id,new.revision,new.workspace_id,new.effective_on,new.name,new.file_path,new.user_id)
     or (old.ends_on is not null and old.ends_on is distinct from new.ends_on)
     or (new.ends_on is not null and new.ends_on<=new.effective_on)
     or old.revoked_at is not null then raise exception 'Immutable version'; end if;
   if new.revoked_at is null then return new; end if;
 end if;
 return case when tg_op='DELETE' then old else new end;
end $$;
drop trigger if exists guard_version on public.documents;
create trigger guard_version before insert or update or delete on public.documents for each row execute function public.guard_version();

-- Earlier chat messages do not carry complete dependency sets. Retire the whole
-- thread on source loss, including titles, previews and follow-up context.
create or replace function public.retire_threads() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='DELETE' or new.revoked_at is not null then
   update public.conversations set retired=true where workspace_id=old.workspace_id and not retired;
 end if;
 return null;
end $$;
drop trigger if exists retire_threads on public.documents;
create trigger retire_threads after update of revoked_at or delete on public.documents for each row execute function public.retire_threads();

drop policy if exists "Users can manage their own documents" on public.documents;
drop policy if exists version_admin on public.documents;
drop policy if exists version_read on public.documents;
create policy version_admin on public.documents for all using(user_id=auth.uid() and revoked_at is null and public.desk_role(workspace_id)='admin')
 with check(user_id=auth.uid() and public.desk_role(workspace_id)='admin' and
 (file_path is null or file_path like user_id::text||'/'||id::text||'/%'));
create policy version_read on public.documents for select using(revoked_at is null and processing_status='ready' and public.desk_role(workspace_id) is not null);

-- Revoke with no RETURNING of a now-invisible row.
create or replace function public.revoke_version(v uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 update public.documents set revoked_at=now() where id=v and revoked_at is null and public.desk_role(workspace_id)='admin';
 if not found then raise exception 'Source unavailable or permission denied'; end if;
end $$;

drop policy if exists shared_pages on public.document_pages;
create policy shared_pages on public.document_pages for select using(exists(select from public.documents d where d.id=document_id));
drop policy if exists shared_chunks on public.document_chunks;
create policy shared_chunks on public.document_chunks for select using(exists(select from public.documents d where d.id=document_id));
drop policy if exists documind_storage_select on storage.objects;
create policy documind_storage_select on storage.objects for select to authenticated using(
 bucket_id='documents' and exists(select from public.documents d where d.file_path=objects.name));
drop policy if exists documind_storage_insert on storage.objects;
create policy documind_storage_insert on storage.objects for insert to authenticated with check(
 bucket_id='documents' and exists(select from public.documents d where d.file_path=objects.name and d.user_id=auth.uid() and d.processing_status='uploading'));
drop policy if exists documind_storage_delete on storage.objects;
create policy documind_storage_delete on storage.objects for delete to authenticated using(
 bucket_id='documents' and exists(select from public.documents d where d.file_path=objects.name and d.user_id=auth.uid()));
drop policy if exists "Users can manage their own conversations" on public.conversations;
drop policy if exists private_thread on public.conversations;
create policy private_thread on public.conversations for all using(user_id=auth.uid() and not retired and public.desk_role(workspace_id) is not null)
 with check(user_id=auth.uid() and not retired and public.desk_role(workspace_id) is not null);
drop policy if exists "Users can access citations for their messages" on public.citations;
drop policy if exists current_citation on public.citations;
create policy current_citation on public.citations for all using(
 exists(select from public.messages m where m.id=message_id) and exists(select from public.documents d where d.id=document_id));

create or replace function public.can_read_sources(w uuid, ids uuid[]) returns boolean language sql stable security invoker set search_path='' as $$
 select cardinality(ids)>0 and cardinality(ids)=(select count(*) from public.documents d
 where d.workspace_id=w and d.id=any(ids) and d.processing_status='ready' and d.revoked_at is null)
$$;
drop policy if exists "Users manage their own analysis runs" on public.analysis_runs;
drop policy if exists current_analysis on public.analysis_runs;
create policy current_analysis on public.analysis_runs for all using(user_id=auth.uid() and public.can_read_sources(workspace_id,document_ids));

create table if not exists public.evidence_runs(
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces on delete cascade,
 author uuid not null default auth.uid() references auth.users,
 document_ids uuid[] not null, snapshot jsonb not null, created_at timestamptz not null default now()
);
create table if not exists public.review_events(
 id uuid primary key default gen_random_uuid(), run_id uuid not null references public.evidence_runs on delete cascade,
 reviewer uuid not null default auth.uid() references auth.users, verdict text not null check(verdict in ('Approve','Reject','Needs review')),
 rationale text not null check(length(trim(rationale)) between 1 and 2000), created_at timestamptz not null default now()
);
alter table public.evidence_runs enable row level security;
alter table public.review_events enable row level security;
grant select,insert on public.evidence_runs, public.review_events to authenticated;
grant select,insert,update,delete on public.workspace_members to authenticated;
drop policy if exists run_read on public.evidence_runs;
create policy run_read on public.evidence_runs for select using(public.can_read_sources(workspace_id,document_ids));
drop policy if exists run_create on public.evidence_runs;
create policy run_create on public.evidence_runs for insert with check(author=auth.uid() and public.can_read_sources(workspace_id,document_ids));
drop policy if exists review_read on public.review_events;
create policy review_read on public.review_events for select using(exists(select from public.evidence_runs r where r.id=run_id));
drop policy if exists review_create on public.review_events;
create policy review_create on public.review_events for insert with check(reviewer=auth.uid() and exists(
 select from public.evidence_runs r where r.id=run_id and public.desk_role(r.workspace_id) in ('admin','reviewer')));
create or replace function public.stamp_event() returns trigger language plpgsql set search_path='' as $$
begin new.created_at=clock_timestamp(); return new; end $$;
drop trigger if exists stamp_event on public.review_events;
create trigger stamp_event before insert on public.review_events for each row execute function public.stamp_event();
drop trigger if exists stamp_event on public.evidence_runs;
create trigger stamp_event before insert on public.evidence_runs for each row execute function public.stamp_event();
revoke delete,update on public.evidence_runs, public.review_events from authenticated;
commit;
