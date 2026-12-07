-- Public media bucket for the "What's new" tutorial video (docs/whats-new.md).
-- Public READ only: objects are served by URL without RLS, and no INSERT/UPDATE/
-- DELETE policy exists, so clients cannot write. Uploads are done by the owner
-- (dashboard) or service role. Idempotent.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('app-media', 'app-media', true, 52428800, array['video/mp4'])
on conflict (id) do update
  set public = true, file_size_limit = 52428800, allowed_mime_types = array['video/mp4'];
