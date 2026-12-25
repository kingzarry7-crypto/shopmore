-- Minimal disposable PostgreSQL schema for supplier storefront publishing integration tests.
create extension if not exists pgcrypto;
do $ begin
  create role anon;
exception when duplicate_object then null;
end $;
do $ begin
  create role authenticated;
exception when duplicate_object then null;
end $;
do $ begin
  create role service_role;
exception when duplicate_object then null;
end $;
create table public.profiles(id uuid primary key, role text not null default 'customer');
create function public.set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at=now(); return new; end $$;
create table public.seller_accounts(
 user_id uuid primary key references public.profiles(id) on delete cascade,
 business_name text not null default 'Test supplier',
 verification_status text not null default 'verified',
 seller_status text not null default 'active',
 subscription_status text not null default 'active',
 current_period_end timestamptz not null default now()+interval '30 days',
 updated_at timestamptz not null default now()
);
create table public.products(
 id text primary key, slug text not null unique, title text not null, category text not null,
 brand text not null default '', price numeric(12,2) not null, old_price numeric(12,2) not null default 0,
 rating numeric(3,2) not null default 0, reviews integer not null default 0, badge text not null default '',
 description text not null default '', options jsonb not null default '[]', colors jsonb not null default '[]',
 image_url text not null default '', active boolean not null default true, stock integer not null default 0,
 images jsonb not null default '[]', low_stock_threshold integer not null default 5,
 seller_id uuid references public.seller_accounts(user_id), manual_sales_count integer not null default 0,
 updated_at timestamptz not null default now()
);
