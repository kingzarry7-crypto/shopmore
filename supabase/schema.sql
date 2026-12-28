-- Shop More database. Run in Supabase SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  phone text,
  full_name text,
  avatar_url text not null default '',
  role text not null default 'customer' check (role in ('customer','admin')),
  marketing_opt_in boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Only server-allowlisted owner accounts are administrators. No client role can grant access.
create table if not exists public.admin_allowlist (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  created_at timestamptz not null default now()
);
alter table public.admin_allowlist enable row level security;
revoke all on public.admin_allowlist from public, anon, authenticated;
grant all on public.admin_allowlist to service_role;

create table if not exists public.products (
  id text primary key,
  slug text not null unique,
  title text not null,
  category text not null,
  price numeric(12,2) not null check (price > 0),
  old_price numeric(12,2) not null default 0,
  rating numeric(3,2) not null default 0,
  reviews integer not null default 0,
  badge text not null default '',
  description text not null,
  options jsonb not null default '[]'::jsonb,
  colors jsonb not null default '[]'::jsonb,
  image_url text not null default '',
  images jsonb not null default '[]'::jsonb,
  active boolean not null default true,
  stock integer not null default 0 check (stock >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  status text not null default 'pending' check (status in ('pending','paid','processing','shipped','delivered','cancelled')),
  payment_method text not null default 'flutterwave' check (payment_method = 'flutterwave'),
  payment_status text not null default 'pending' check (payment_status in ('pending','paid','failed','refunded')),
  payment_provider text not null default 'flutterwave' check (payment_provider = 'flutterwave'),
  payment_expires_at timestamptz,
  flutterwave_tx_ref text,
  payment_reference text,
  payment_submitted_at timestamptz,
  opay_reference text unique,
  opay_order_no text,
  first_name text not null,
  last_name text not null,
  phone text not null,
  email text not null,
  address text not null,
  city text not null,
  state text not null,
  subtotal numeric(12,2) not null check (subtotal >= 0),
  shipping numeric(12,2) not null default 0 check (shipping >= 0),
  total numeric(12,2) not null check (total >= 0),
  currency text not null default 'NGN',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.enforce_flutterwave_only_customer_orders()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if new.payment_method is distinct from 'flutterwave'
     or new.payment_provider is distinct from 'flutterwave' then
    raise exception 'Flutterwave is the only supported ShopMore customer checkout payment provider';
  end if;
  if tg_op = 'INSERT' then
    new.status := 'pending';
    new.payment_status := 'pending';
    new.payment_reference := null;
    new.payment_submitted_at := null;
    new.opay_reference := null;
    new.opay_order_no := null;
  end if;
  return new;
end;
$$;

drop trigger if exists enforce_flutterwave_only_customer_orders on public.orders;
create trigger enforce_flutterwave_only_customer_orders
before insert or update of payment_method, payment_provider
on public.orders
for each row
execute function public.enforce_flutterwave_only_customer_orders();

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id text not null references public.products(id) on delete restrict,
  title text not null,
  price numeric(12,2) not null,
  quantity integer not null check (quantity between 1 and 20),
  size text not null default '',
  color text not null default ''
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text not null,
  category text not null default 'announcement' check (category in ('announcement','promotion','warning','order','support')),
  read_at timestamptz,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create index if not exists messages_user_unread_created_idx on public.messages (user_id, created_at desc) where read_at is null;

create table if not exists public.broadcasts (
  id uuid primary key default gen_random_uuid(),
  subject text not null,
  message text not null,
  audience text not null default 'subscribers',
  sent_count integer not null default 0,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create or replace function public.set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end; $$;

drop trigger if exists profiles_updated_at on public.profiles;
create trigger profiles_updated_at before update on public.profiles for each row execute function public.set_updated_at();
drop trigger if exists products_updated_at on public.products;
create trigger products_updated_at before update on public.products for each row execute function public.set_updated_at();
drop trigger if exists orders_updated_at on public.orders;
create trigger orders_updated_at before update on public.orders for each row execute function public.set_updated_at();

create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
begin
  insert into public.profiles(id,email,phone,full_name,marketing_opt_in)
  values(new.id,new.email,new.phone,coalesce(new.raw_user_meta_data->>'full_name',''),coalesce((new.raw_user_meta_data->>'marketing_opt_in')::boolean,false))
  on conflict (id) do update set email=excluded.email, phone=excluded.phone;
  return new;
end; $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

create or replace function public.is_admin() returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.admin_allowlist where user_id=auth.uid());

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_admin() to service_role;
$$;

alter table public.profiles enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.messages enable row level security;
alter table public.broadcasts enable row level security;

drop policy if exists profiles_self on public.profiles;
create policy profiles_self on public.profiles for select to authenticated using (id=auth.uid() or public.is_admin());

drop policy if exists products_public_read on public.products;
drop policy if exists products_anon_read on public.products;
drop policy if exists products_authenticated_read on public.products;
create policy products_anon_read on public.products for select to anon using (active=true);
create policy products_authenticated_read on public.products for select to authenticated using (active=true or public.is_admin());
drop policy if exists products_admin_insert on public.products;
create policy products_admin_insert on public.products for insert to authenticated with check (public.is_admin());
drop policy if exists products_admin_update on public.products;
create policy products_admin_update on public.products for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists products_admin_delete on public.products;
create policy products_admin_delete on public.products for delete to authenticated using (public.is_admin());

drop policy if exists orders_self_read on public.orders;
create policy orders_self_read on public.orders for select to authenticated using (user_id=auth.uid() or public.is_admin());
drop policy if exists order_items_self_read on public.order_items;
create policy order_items_self_read on public.order_items for select to authenticated using (exists(select 1 from public.orders o where o.id=order_id and (o.user_id=auth.uid() or public.is_admin())));

drop policy if exists messages_self_read on public.messages;
create policy messages_self_read on public.messages for select to authenticated using (user_id=auth.uid() or public.is_admin());

drop policy if exists broadcasts_admin_read on public.broadcasts;
create policy broadcasts_admin_read on public.broadcasts for select to authenticated using (public.is_admin());

insert into storage.buckets(id,name,public) values('product-images','product-images',true) on conflict (id) do update set public=true;
insert into storage.buckets(id,name,public) values('profile-avatars','profile-avatars',true) on conflict (id) do update set public=true;
drop policy if exists profile_avatars_public_read on storage.objects;
create policy profile_avatars_public_read on storage.objects for select to anon,authenticated using (bucket_id='profile-avatars');
drop policy if exists profile_avatars_user_insert on storage.objects;
create policy profile_avatars_user_insert on storage.objects for insert to authenticated with check (bucket_id='profile-avatars' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists profile_avatars_user_update on storage.objects;
create policy profile_avatars_user_update on storage.objects for update to authenticated using (bucket_id='profile-avatars' and (storage.foldername(name))[1]=auth.uid()::text) with check (bucket_id='profile-avatars' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists profile_avatars_user_delete on storage.objects;
create policy profile_avatars_user_delete on storage.objects for delete to authenticated using (bucket_id='profile-avatars' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists product_images_public_read on storage.objects;
create policy product_images_public_read on storage.objects for select to anon,authenticated using (bucket_id='product-images');
drop policy if exists product_images_admin_insert on storage.objects;
create policy product_images_admin_insert on storage.objects for insert to authenticated with check (bucket_id='product-images' and public.is_admin());
drop policy if exists product_images_admin_update on storage.objects;
create policy product_images_admin_update on storage.objects for update to authenticated using (bucket_id='product-images' and public.is_admin()) with check (bucket_id='product-images' and public.is_admin());
drop policy if exists product_images_admin_delete on storage.objects;
create policy product_images_admin_delete on storage.objects for delete to authenticated using (bucket_id='product-images' and public.is_admin());


-- Inventory hardening: reserve and release stock inside PostgreSQL.
alter table public.orders add column if not exists stock_reserved boolean not null default false;
create index if not exists orders_manual_transfer_expiry_idx on public.orders(payment_expires_at) where payment_status='pending' and payment_method='opay';

create or replace function public.reserve_order_stock(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path=public
as $$
declare item record;
begin
  if not exists(select 1 from public.orders where id=p_order_id) then
    raise exception 'Order not found';
  end if;
  if exists(select 1 from public.orders where id=p_order_id and stock_reserved=true) then
    return;
  end if;

  for item in
    select product_id, quantity
    from public.order_items
    where order_id=p_order_id
  loop
    update public.products
      set stock=stock-item.quantity, updated_at=now()
      where id=item.product_id
        and active=true
        and stock >= item.quantity;
    if not found then
      raise exception 'Insufficient stock for product %', item.product_id;
    end if;
  end loop;

  update public.orders
    set stock_reserved=true, updated_at=now()
    where id=p_order_id;
end;
$$;

create or replace function public.release_order_stock(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path=public
as $$
declare item record;
begin
  if not exists(
    select 1 from public.orders
    where id=p_order_id and stock_reserved=true and payment_status <> 'paid'
  ) then
    return;
  end if;

  for item in
    select product_id, quantity
    from public.order_items
    where order_id=p_order_id
  loop
    update public.products
      set stock=stock+item.quantity, updated_at=now()
      where id=item.product_id;
  end loop;

  update public.orders
    set stock_reserved=false, updated_at=now()
    where id=p_order_id;
end;
$$;

revoke all on function public.reserve_order_stock(uuid) from public;
revoke all on function public.release_order_stock(uuid) from public;
grant execute on function public.reserve_order_stock(uuid) to service_role;
grant execute on function public.release_order_stock(uuid) to service_role;
