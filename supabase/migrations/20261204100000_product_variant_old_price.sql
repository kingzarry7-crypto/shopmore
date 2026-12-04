-- Variant price schema parity: the storefront API and importer already read/write old_price.
-- Additive and safe for existing product variants.

alter table public.product_variants
  add column if not exists old_price numeric(12,2) not null default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'product_variants_old_price_nonnegative'
      and conrelid = 'public.product_variants'::regclass
  ) then
    alter table public.product_variants
      add constraint product_variants_old_price_nonnegative check (old_price >= 0);
  end if;
end;
$;
