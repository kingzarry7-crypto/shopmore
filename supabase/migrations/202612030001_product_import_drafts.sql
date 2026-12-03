-- ShopMore multi-supplier product import review queue.
-- Supplier credentials are intentionally not stored here; supplier connections are added later.
create table if not exists public.product_import_drafts (
  id uuid primary key default gen_random_uuid(),
  supplier text not null check (supplier in ('aliexpress','cjdropshipping','alibaba','other')),
  supplier_product_id text,
  source_url text not null default '',
  title text not null,
  description text not null,
  category text not null,
  brand text not null default '',
  image_url text not null default '',
  source_cost numeric(14,2) not null check (source_cost >= 0),
  shipping_cost numeric(14,2) not null default 0 check (shipping_cost >= 0),
  source_stock integer not null default 0 check (source_stock between 0 and 1000000),
  currency text not null default 'NGN',
  exchange_rate numeric(16,6) not null default 1 check (exchange_rate > 0),
  landed_cost numeric(14,2) not null check (landed_cost >= 0),
  markup_percent numeric(5,2) not null default 50 check (markup_percent = 50),
  suggested_price numeric(14,2) not null check (suggested_price > 0),
  raw_data jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending','publishing','approved','rejected')),
  product_id text references public.products(id) on delete set null,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists product_import_drafts_supplier_external_uidx
  on public.product_import_drafts(supplier, supplier_product_id)
  where supplier_product_id is not null and supplier_product_id <> '';
create index if not exists product_import_drafts_status_created_idx
  on public.product_import_drafts(status, created_at desc);
alter table public.product_import_drafts enable row level security;
revoke all on public.product_import_drafts from anon, authenticated;
grant all on public.product_import_drafts to service_role;
