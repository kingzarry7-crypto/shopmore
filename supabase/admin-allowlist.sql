-- Apply this once to an existing Shop More Supabase project before deploying the private-admin release.
create table if not exists public.admin_allowlist (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  created_at timestamptz not null default now()
);

alter table public.admin_allowlist enable row level security;
revoke all on public.admin_allowlist from public, anon, authenticated;
grant all on public.admin_allowlist to service_role;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $
  select exists (
    select 1
    from public.admin_allowlist
    where user_id = auth.uid()
  );
$$;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_admin() to service_role;

-- Keep the public catalog readable without granting anon access to the admin helper.
drop policy if exists products_public_read on public.products;
drop policy if exists products_anon_read on public.products;
drop policy if exists products_authenticated_read on public.products;
create policy products_anon_read on public.products for select to anon using (active = true);
create policy products_authenticated_read on public.products for select to authenticated using (active = true or public.is_admin());
