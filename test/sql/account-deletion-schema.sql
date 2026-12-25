-- Minimal disposable PostgreSQL schema for account-deletion/read-receipt migration integration tests.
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
create schema auth;
create schema private;
create table auth.users(id uuid primary key);
create table public.profiles(
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'customer'
);
create table public.admin_allowlist(user_id uuid primary key references auth.users(id) on delete cascade);
create table public.orders(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id),
  status text not null default 'delivered',
  first_name text not null default '', last_name text not null default '',
  phone text not null default '', email text not null default '',
  address text not null default '', city text not null default '', state text not null default ''
);
create table public.discount_redemptions(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id)
);
create table public.messages(
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references public.profiles(id)
);
create table public.broadcasts(
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references public.profiles(id)
);
create table public.seller_accounts(user_id uuid primary key references public.profiles(id));
create table public.manual_payment_verifications(
 id uuid primary key default gen_random_uuid(), verified_by uuid not null references auth.users(id)
);
create table public.inventory_adjustments(
 id uuid primary key default gen_random_uuid(), adjusted_by uuid not null references auth.users(id),
 adjusted_by_email text not null default ''
);
create table public.order_delivery_history(
 id uuid primary key default gen_random_uuid(), changed_by uuid not null references auth.users(id),
 changed_by_email text not null default ''
);
create table public.order_refunds(
 id uuid primary key default gen_random_uuid(), refunded_by uuid not null references auth.users(id)
);
create table public.manual_payment_rejections(
 id uuid primary key default gen_random_uuid(), rejected_by uuid not null references auth.users(id),
 rejected_by_email text not null default ''
);
create table public.variant_inventory_adjustments(
 id uuid primary key default gen_random_uuid(), adjusted_by uuid not null references auth.users(id),
 adjusted_by_email text not null default ''
);
create table public.admin_order_notes(
 id uuid primary key default gen_random_uuid(), created_by uuid not null references auth.users(id),
 created_by_email text not null default ''
);
create table public.order_status_history(
 id uuid primary key default gen_random_uuid(), changed_by uuid not null references auth.users(id),
 changed_by_email text not null default ''
);
create table public.customer_referrals(id uuid primary key default gen_random_uuid());
create table public.customer_referral_review_events(
 id uuid primary key default gen_random_uuid(),
 referral_id uuid not null references public.customer_referrals(id),
 referrer_id uuid not null references auth.users(id),
 referred_user_id uuid not null references auth.users(id),
 actor_admin_id uuid not null references public.profiles(id),
 decision text not null default 'approved',
 reason text not null default '',
 created_at timestamptz not null default now()
);
create table public.promotion_redemptions(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id)
);
create table public.supplier_b2b_orders(
 id uuid primary key default gen_random_uuid(),
 buyer_user_id uuid not null references auth.users(id)
);
create table public.support_messages(
 id uuid primary key default gen_random_uuid(),
 conversation_id uuid not null,
 sender_type text not null,
 is_internal boolean not null default false,
 created_at timestamptz not null default now()
);
