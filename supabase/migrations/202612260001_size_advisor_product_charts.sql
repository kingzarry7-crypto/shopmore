-- Per-product garment measurements used by the ShopMore Size Advisor.
alter table public.products
  add column if not exists size_chart jsonb not null default '{"unit":"cm","sizes":[]}'::jsonb;

comment on column public.products.size_chart is
  'Seller-provided garment measurements by size; consumed by the customer Size Advisor.';
