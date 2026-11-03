-- Private checkout-started cart snapshots for owner-only recovery review.
-- No payment, customer address, or email is copied into this table.

create table if not exists public.abandoned_carts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  items jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 50),
  subtotal numeric(12,2) not null check (subtotal >= 0),
  currency text not null default 'NGN' check (currency = 'NGN'),
  status text not null default 'active' check (status in ('active', 'converted', 'recovered')),
  checkout_started_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  converted_order_id uuid unique references public.orders(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint abandoned_carts_conversion_state_check
    check ((status = 'active' and converted_order_id is null) or (status in ('converted', 'recovered')))
);

create index if not exists abandoned_carts_active_last_seen_idx
  on public.abandoned_carts (last_seen_at desc)
  where status = 'active';
create index if not exists abandoned_carts_user_status_idx
  on public.abandoned_carts (user_id, status);

alter table public.abandoned_carts enable row level security;
revoke all on table public.abandoned_carts from public, anon, authenticated, service_role;
grant select, insert, update on table public.abandoned_carts to service_role;
