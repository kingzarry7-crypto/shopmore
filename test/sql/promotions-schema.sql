-- Real PostgreSQL integration tests for the automatic promotion RPC.
-- Runs in an isolated disposable PostgreSQL instance in Buildkite.
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key);
create table if not exists public.orders (
  id uuid primary key,
  user_id uuid not null references auth.users(id),
  subtotal numeric(12,2) not null,
  shipping numeric(12,2) not null default 0,
  total numeric(12,2) not null,
  status text not null,
  payment_status text not null,
  coupon_code text,
  discount_amount numeric(12,2) not null default 0,
  updated_at timestamptz not null default now()
);
