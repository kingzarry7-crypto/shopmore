-- Admin-managed historical sold units; paid order quantities continue to be counted automatically.
alter table public.products
  add column if not exists manual_sales_count integer not null default 0;

alter table public.products
  drop constraint if exists products_manual_sales_count_check;

alter table public.products
  add constraint products_manual_sales_count_check
  check (manual_sales_count >= 0 and manual_sales_count <= 1000000);

comment on column public.products.manual_sales_count is
  'Admin-entered historical units sold; public sales_count adds verified paid order quantities.';
