-- Add optional manufacturer/brand metadata to catalogue products.
-- Existing products remain valid and receive an empty brand until edited in Admin.
alter table public.products
  add column if not exists brand text not null default '';

comment on column public.products.brand is
  'Optional product brand/manufacturer name displayed on the storefront.';
