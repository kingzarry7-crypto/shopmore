-- Preserve genuine supplier regular prices separately from variant sale prices.
-- Existing variants remain unchanged (old_price = 0 means no displayed discount).
alter table public.product_variants
  add column if not exists old_price numeric(12,2) not null default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'product_variants_old_price_check'
      and conrelid = 'public.product_variants'::regclass
  ) then
    alter table public.product_variants
      add constraint product_variants_old_price_check
      check (old_price >= 0 and (old_price = 0 or old_price > price));
  end if;
end $$;
