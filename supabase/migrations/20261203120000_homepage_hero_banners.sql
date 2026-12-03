-- Admin-managed ShopMore homepage hero carousel.
create table if not exists public.homepage_hero_banners (
  id uuid primary key default gen_random_uuid(),
  eyebrow text not null default '' check (char_length(eyebrow) <= 70),
  title text not null check (char_length(title) between 1 and 140),
  description text not null default '' check (char_length(description) <= 500),
  button_label text not null default 'Shop now' check (char_length(button_label) <= 40),
  button_url text not null default '/shop' check (char_length(button_url) <= 1000),
  image_url text not null check (char_length(image_url) <= 1000),
  mobile_image_url text not null default '' check (char_length(mobile_image_url) <= 1000),
  badge_text text not null default '' check (char_length(badge_text) <= 100),
  sort_order integer not null default 0,
  active boolean not null default true,
  starts_at timestamptz,
  ends_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint homepage_hero_dates_valid check (starts_at is null or ends_at is null or ends_at > starts_at)
);
create index if not exists homepage_hero_banners_public_order_idx
  on public.homepage_hero_banners(active, sort_order, created_at);
alter table public.homepage_hero_banners enable row level security;
drop policy if exists homepage_hero_public_read on public.homepage_hero_banners;
create policy homepage_hero_public_read on public.homepage_hero_banners
  for select to anon, authenticated
  using (active = true and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now()));
drop policy if exists homepage_hero_admin_all on public.homepage_hero_banners;
create policy homepage_hero_admin_all on public.homepage_hero_banners
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select on public.homepage_hero_banners to anon, authenticated;
grant insert, update, delete on public.homepage_hero_banners to authenticated;
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('hero-banners', 'hero-banners', true, 8388608, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 8388608, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists hero_banners_public_read on storage.objects;
create policy hero_banners_public_read on storage.objects for select to anon, authenticated
  using (bucket_id = 'hero-banners');
drop policy if exists hero_banners_admin_insert on storage.objects;
create policy hero_banners_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'hero-banners' and public.is_admin());
drop policy if exists hero_banners_admin_update on storage.objects;
create policy hero_banners_admin_update on storage.objects for update to authenticated
  using (bucket_id = 'hero-banners' and public.is_admin())
  with check (bucket_id = 'hero-banners' and public.is_admin());
drop policy if exists hero_banners_admin_delete on storage.objects;
create policy hero_banners_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'hero-banners' and public.is_admin());
