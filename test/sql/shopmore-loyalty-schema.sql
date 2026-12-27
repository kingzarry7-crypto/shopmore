create extension if not exists pgcrypto;
create table public.profiles (id uuid primary key, role text not null default 'customer', full_name text, email text, phone text);
create table public.products (id text primary key,title text not null,category text,price numeric(12,2) not null,stock integer not null default 0,active boolean not null default true,seller_id uuid,image_url text,images text[] not null default '{}',created_at timestamptz not null default now(),updated_at timestamptz not null default now());
create table public.product_variants (id uuid primary key default gen_random_uuid(),product_id text not null references public.products(id) on delete cascade,attributes jsonb not null default '{}',active boolean not null default true,stock integer not null default 0);
create table public.customer_addresses (id uuid primary key default gen_random_uuid(),user_id uuid not null references public.profiles(id) on delete cascade,label text not null default 'Home',recipient_name text not null,phone text not null,address text not null,city text not null,state text not null,is_default boolean not null default false,created_at timestamptz not null default now());
create table public.orders (id uuid primary key default gen_random_uuid(),user_id uuid references public.profiles(id) on delete cascade,status text not null default 'pending',payment_status text not null default 'pending',subtotal numeric(12,2) not null default 0,shipping numeric(12,2) not null default 0,total numeric(12,2) not null default 0);
create table public.product_reviews (id uuid primary key default gen_random_uuid(),product_id text not null references public.products(id),user_id uuid not null references public.profiles(id),status text not null default 'pending',verified_purchase boolean not null default false,photos text[] not null default '{}');
-- Existing profiles allow the migration test to exercise its welcome-points backfill.
insert into public.profiles(id,role,full_name) values
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','admin','Existing Admin'),
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','seller','Existing Seller'),
  ('ffffffff-ffff-4fff-8fff-ffffffffffff','customer','Existing Customer');
