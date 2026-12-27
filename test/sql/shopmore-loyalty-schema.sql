-- Disposable PostgreSQL fixture for ShopMore loyalty integration coverage.
create extension if not exists pgcrypto;
create schema auth;
create table auth.users(id uuid primary key);
create table public.profiles(
 id uuid primary key references auth.users(id) on delete cascade,
 created_at timestamptz not null default now()
);
create table public.products(
 id text primary key,
 slug text not null unique,
 title text not null,
 category text not null default 'Electronics',
 price numeric(12,2) not null,
 image_url text not null default '',
 active boolean not null default true,
 stock integer not null default 0 check(stock >= 0),
 updated_at timestamptz not null default now()
);
create table public.orders(
 id uuid primary key default gen_random_uuid(),
 user_id uuid references public.profiles(id) on delete set null,
 status text not null default 'pending',
 payment_status text not null default 'pending',
 subtotal numeric(12,2) not null default 0,
 total numeric(12,2) not null default 0
);
create table public.product_reviews(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 product_id text not null references public.products(id),
 status text not null default 'pending',
 photos text[] not null default '{}'
);
create table public.customer_addresses(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.profiles(id) on delete cascade,
 label text not null default 'Home',
 recipient_name text not null,
 phone text not null,
 address text not null,
 city text not null,
 state text not null
);
create table public.product_variants(
 id uuid primary key default gen_random_uuid(),
 product_id text not null references public.products(id),
 active boolean not null default true
);
