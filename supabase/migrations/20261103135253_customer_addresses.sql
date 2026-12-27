-- Customer-owned reusable delivery addresses.
create table if not exists public.customer_addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  label text not null default 'Home',
  recipient_name text not null,
  phone text not null,
  address text not null,
  city text not null,
  state text not null,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists customer_addresses_user_created_idx
  on public.customer_addresses(user_id, is_default desc, created_at desc);

create unique index if not exists customer_addresses_one_default_per_user
  on public.customer_addresses(user_id) where is_default = true;

alter table public.customer_addresses enable row level security;
drop policy if exists customer_addresses_self_select on public.customer_addresses;
create policy customer_addresses_self_select on public.customer_addresses
  for select to authenticated using (user_id = auth.uid());
drop policy if exists customer_addresses_self_insert on public.customer_addresses;
create policy customer_addresses_self_insert on public.customer_addresses
  for insert to authenticated with check (user_id = auth.uid());
drop policy if exists customer_addresses_self_update on public.customer_addresses;
create policy customer_addresses_self_update on public.customer_addresses
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists customer_addresses_self_delete on public.customer_addresses;
create policy customer_addresses_self_delete on public.customer_addresses
  for delete to authenticated using (user_id = auth.uid());

revoke all on public.customer_addresses from anon;
grant select, insert, update, delete on public.customer_addresses to authenticated;
grant all on public.customer_addresses to service_role;
