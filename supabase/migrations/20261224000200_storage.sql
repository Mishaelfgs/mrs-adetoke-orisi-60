-- Buckets. Voice and video are private; only the gallery is public.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('birthday-gallery', 'birthday-gallery', true, 8388608, array['image/jpeg', 'image/png', 'image/webp']),
  ('birthday-audio', 'birthday-audio', false, 8388608, array['audio/mp4', 'audio/webm', 'audio/ogg']),
  ('birthday-videos', 'birthday-videos', false, 36700160, array['video/mp4', 'video/webm'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Visitors have no policy here at all. They upload with one-time signed URLs and
-- play approved media through short-lived signed URLs, both issued by the server.
create policy "admins read celebration files" on storage.objects
  for select to authenticated
  using (bucket_id in ('birthday-gallery', 'birthday-audio', 'birthday-videos') and public.is_admin());
create policy "admins delete celebration files" on storage.objects
  for delete to authenticated
  using (bucket_id in ('birthday-gallery', 'birthday-audio', 'birthday-videos') and public.is_admin());
create policy "admins upload photos" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'birthday-gallery' and public.is_admin());
