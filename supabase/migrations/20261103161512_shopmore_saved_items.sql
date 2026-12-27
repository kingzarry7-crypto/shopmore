-- Customer-owned saved products (wishlist), independent of device-local storage.
create table if not exists public.saved_items (id uuid primary key default gen_random_uuid(),user_id uuid not null references public.profiles(id) on delete cascade,product_id text not null references public.products(id) on delete cascade,created_at timestamptz not null default now(),constraint saved_items_user_product_unique unique (user_id,product_id));
create index if not exists saved_items_user_created_idx on public.saved_items(user_id,created_at desc);
alter table public.saved_items enable row level security;
drop policy if exists saved_items_customer_select on public.saved_items;
create policy saved_items_customer_select on public.saved_items for select to authenticated using (user_id=auth.uid());
revoke all on public.saved_items from anon,authenticated;
grant select on public.saved_items to authenticated;
grant all on public.saved_items to service_role;
