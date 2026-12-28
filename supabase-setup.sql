create extension if not exists pgcrypto;

create table if not exists public.love_entries (
  id text primary key,
  kind text not null check (kind in ('memories', 'notes', 'stories')),
  title text not null default '',
  date text not null default '',
  author text not null default '',
  content text not null default '',
  created_at timestamptz not null default now()
);

alter table public.love_entries enable row level security;
grant select, insert, update, delete on public.love_entries to anon, authenticated;

drop policy if exists "Public can read love entries" on public.love_entries;
create policy "Public can read love entries"
  on public.love_entries for select to anon, authenticated using (true);

drop policy if exists "Public can add love entries" on public.love_entries;
create policy "Public can add love entries"
  on public.love_entries for insert to anon, authenticated with check (true);

drop policy if exists "Public can edit love entries" on public.love_entries;
create policy "Public can edit love entries"
  on public.love_entries for update to anon, authenticated using (true) with check (true);

drop policy if exists "Public can delete love entries" on public.love_entries;
create policy "Public can delete love entries"
  on public.love_entries for delete to anon, authenticated using (true);

create table if not exists public.love_gallery (
  id text primary key,
  media_type text not null check (media_type in ('image', 'video')),
  object_path text,
  source_url text,
  name text not null default '',
  alt text not null default '',
  is_default boolean not null default false,
  sort_order integer not null default 100,
  created_at timestamptz not null default now(),
  check ((is_default and source_url is not null and object_path is null) or
         (not is_default and object_path is not null and source_url is null))
);

alter table public.love_gallery enable row level security;
grant select, insert, update, delete on public.love_gallery to anon, authenticated;

drop policy if exists "Public can read gallery" on public.love_gallery;
create policy "Public can read gallery"
  on public.love_gallery for select to anon, authenticated using (true);

drop policy if exists "Public can add gallery items" on public.love_gallery;
create policy "Public can add gallery items"
  on public.love_gallery for insert to anon, authenticated with check (true);

drop policy if exists "Public can edit gallery items" on public.love_gallery;
create policy "Public can edit gallery items"
  on public.love_gallery for update to anon, authenticated using (true) with check (true);

drop policy if exists "Public can delete gallery items" on public.love_gallery;
create policy "Public can delete gallery items"
  on public.love_gallery for delete to anon, authenticated using (true);

insert into public.love_gallery (id, media_type, source_url, name, alt, is_default, sort_order)
values
  ('default-photo-1', 'image', 'assets/IMG_20261215_205826_554.jpg', 'Photo 1', 'A favorite school memory together', true, 1),
  ('default-photo-2', 'image', 'assets/IMG_20261215_221232_894.jpg', 'Photo 2', 'A school day with friends', true, 2),
  ('default-photo-3', 'image', 'assets/IMG_20261215_221254_036.jpg', 'Photo 3', 'A favorite portrait at school', true, 3),
  ('default-photo-4', 'image', 'assets/IMG_20261215_221307_342.jpg', 'Photo 4', 'A happy moment together', true, 4),
  ('default-photo-5', 'image', 'assets/IMG_20261215_221315_007.jpg', 'Photo 5', 'A favorite school memory together', true, 5),
  ('default-photo-6', 'image', 'assets/IMG_20261216_123344_056.jpg', 'Photo 6', 'A smiling school memory', true, 6)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'love-media',
  'love-media',
  true,
  52428800,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'video/mp4', 'video/webm', 'video/quicktime', 'video/ogg']
)
on conflict (id) do update set public = true;

drop policy if exists "Public can read love media" on storage.objects;
create policy "Public can read love media"
  on storage.objects for select to anon, authenticated using (bucket_id = 'love-media');

drop policy if exists "Public can upload love media" on storage.objects;
create policy "Public can upload love media"
  on storage.objects for insert to anon, authenticated with check (bucket_id = 'love-media');

drop policy if exists "Public can delete love media" on storage.objects;
create policy "Public can delete love media"
  on storage.objects for delete to anon, authenticated using (bucket_id = 'love-media');

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'love_entries'
  ) then
    alter publication supabase_realtime add table public.love_entries;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'love_gallery'
  ) then
    alter publication supabase_realtime add table public.love_gallery;
  end if;
end
$$;
