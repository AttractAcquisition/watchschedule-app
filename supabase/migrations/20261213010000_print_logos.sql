-- Each officer may only access their own logos on their current vessel.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('print-logos', 'print-logos', false, 1048576, array['image/png'])
on conflict (id) do nothing;

create policy "print_logos_own_account_and_vessel" on storage.objects
for all to authenticated
using (
  bucket_id = 'print-logos'
  and (storage.foldername(name))[1] = current_vessel_id()::text
  and (storage.foldername(name))[2] = (select auth.uid())::text
)
with check (
  bucket_id = 'print-logos'
  and (storage.foldername(name))[1] = current_vessel_id()::text
  and (storage.foldername(name))[2] = (select auth.uid())::text
);
