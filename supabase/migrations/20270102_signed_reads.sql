-- Keep authenticated file bodies off the reusable object URL. Only issue
-- signed links for visible rows. The owner can also clean up stored files.
begin;
drop policy if exists documind_storage_select on storage.objects;
create policy documind_storage_select on storage.objects for select to authenticated
using (
  bucket_id='documents' and
  storage.allow_any_operation(array['object.sign','object.delete_many']) and
  exists (select from public.documents d where d.file_path=objects.name)
);
commit;
