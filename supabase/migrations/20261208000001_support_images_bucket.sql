-- Support pictures: a PRIVATE Storage bucket (studio/api/_lib/support-images.ts).
--
-- Pictures sent with a support message used to be public Sanity assets.
-- They now go to this bucket, which is not public and has no policies on
-- storage.objects: only the service role (the Studio's server functions)
-- can read or write it. People see a picture through a signed address that
-- the server makes for them, and that stops working after an hour.
--
-- The server also creates the bucket on its first upload if this has not
-- been run, with the same settings.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('support-images', 'support-images', false, 3000000, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
