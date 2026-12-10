-- Store optional per-variant product imagery used by the public catalogue API.
alter table public.product_variants
  add column if not exists image_url text;
