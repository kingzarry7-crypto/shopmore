-- Editable ShopMore store configuration. Values are public checkout information,
-- not credentials. All writes are performed by the owner-only service API.
create table if not exists public.store_settings (
  id integer primary key check (id = 1),
  store_name text not null default 'ShopMore',
  support_email text not null default '',
  support_phone text not null default '',
  announcement text not null default 'Free delivery on orders over ₦75,000 · Pay with OPay',
  shipping_fee numeric(12,2) not null default 1500 check (shipping_fee >= 0),
  free_shipping_from numeric(12,2) not null default 75000 check (free_shipping_from >= 0),
  delivery_areas jsonb not null default '[]'::jsonb check (jsonb_typeof(delivery_areas) = 'array'),
  opay_account_name text not null default '',
  opay_account_number text not null default '',
  palmpay_account_name text not null default '',
  palmpay_account_number text not null default '',
  updated_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.store_settings(id) values (1) on conflict (id) do nothing;

alter table public.store_settings enable row level security;
revoke all on public.store_settings from public, anon, authenticated;
grant select, insert, update on public.store_settings to service_role;
