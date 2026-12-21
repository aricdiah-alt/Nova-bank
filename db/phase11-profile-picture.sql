-- ============================================================================
-- Nova Bank Phase 11: Profile pictures
-- Run once in the Nova Bank Supabase project SQL Editor. Safe to re-run.
-- No DO blocks (the SQL editor in this project rejects them).
--
-- Customers upload a profile picture from Profile settings. The image is
-- stored in a public Supabase Storage bucket called "avatars", in a folder
-- named after the customer's user id, and the public URL is saved on their
-- profile so it can show in the dashboard header and greeting.
--
-- Security: anyone may READ avatar images (they are profile pictures shown
-- in the app), but a signed-in customer can only upload, replace or delete
-- files inside their own folder. Nobody can touch another customer's files.
-- ============================================================================

-- Where the public picture URL lives on each profile.
alter table public.profiles add column if not exists avatar_url text;

-- Customers already may update their own profile row (name, phone,
-- preferences). Re-grant so avatar_url updates work on older projects too;
-- the existing "profiles: update own" RLS policy still limits each
-- customer to their own row.
grant select, update on public.profiles to authenticated;

-- Public avatars bucket, 2 MB per file, images only. The app resizes
-- uploads to a small square before sending, so files stay well under this.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  true,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Anyone may view profile pictures.
drop policy if exists "avatars: public read" on storage.objects;
create policy "avatars: public read"
  on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'avatars');

-- A signed-in customer may upload only into their own folder,
-- for example "<user-id>/avatar.webp".
drop policy if exists "avatars: upload own" on storage.objects;
create policy "avatars: upload own"
  on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Replacing their own picture (the app uploads with upsert).
drop policy if exists "avatars: update own" on storage.objects;
create policy "avatars: update own"
  on storage.objects
  for update to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Removing their own picture.
drop policy if exists "avatars: delete own" on storage.objects;
create policy "avatars: delete own"
  on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
