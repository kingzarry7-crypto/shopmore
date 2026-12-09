create table if not exists public.product_review_requests (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id text not null references public.products(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','sent','failed','skipped')),
  sent_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  unique (order_id, product_id, user_id)
);
create index if not exists product_review_requests_status_idx
  on public.product_review_requests(status, created_at);
alter table public.product_review_requests enable row level security;
revoke all on public.product_review_requests from public, anon, authenticated;
grant all on public.product_review_requests to service_role;
