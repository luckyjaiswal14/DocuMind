alter table public.documents
 add column if not exists content_sha256 text check (content_sha256 ~ '^[a-f0-9]{64}$'),
 add column if not exists parser_version text;
create unique index if not exists documents_unique_source on public.documents(workspace_id,content_sha256) where content_sha256 is not null;

create or replace function public.freeze_source() returns trigger language plpgsql set search_path=public as $$
begin
 if old.content_sha256 is not null and
 (new.content_sha256,new.parser_version,new.file_path,new.workspace_id,new.file_type,new.user_id)
 is distinct from (old.content_sha256,old.parser_version,old.file_path,old.workspace_id,old.file_type,old.user_id)
 then raise exception 'Source identity is immutable'; end if;
 return new;
end $$;
drop trigger if exists freeze_source on public.documents;
create trigger freeze_source before update on public.documents for each row execute function public.freeze_source();
