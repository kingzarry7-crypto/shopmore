-- Keep every homepage hero admin policy on the private allowlist helper.
-- The public.is_admin() wrapper was intentionally revoked when the helper moved
-- to the private schema; calling it from these policies causes permission errors.
grant usage on schema private to authenticated, service_role;
grant execute on function private.is_admin() to authenticated, service_role;

drop policy if exists homepage_hero_admin_all on public.homepage_hero_banners;
create policy homepage_hero_admin_all
  on public.homepage_hero_banners
  for all to authenticated
  using (private.is_admin())
  with check (private.is_admin());

drop policy if exists hero_banners_admin_insert on storage.objects;
create policy hero_banners_admin_insert
  on storage.objects for insert to authenticated
  with check (bucket_id = 'hero-banners' and private.is_admin());

drop policy if exists hero_banners_admin_update on storage.objects;
create policy hero_banners_admin_update
  on storage.objects for update to authenticated
  using (bucket_id = 'hero-banners' and private.is_admin())
  with check (bucket_id = 'hero-banners' and private.is_admin());

drop policy if exists hero_banners_admin_delete on storage.objects;
create policy hero_banners_admin_delete
  on storage.objects for delete to authenticated
  using (bucket_id = 'hero-banners' and private.is_admin());
