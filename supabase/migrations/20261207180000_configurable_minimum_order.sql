-- Let the store owner configure or disable the minimum products subtotal for checkout.
alter table public.store_settings
  add column if not exists minimum_order_enabled boolean not null default true,
  add column if not exists minimum_order_amount numeric(12,2) not null default 15000;

alter table public.store_settings
  drop constraint if exists store_settings_minimum_order_amount_check;
alter table public.store_settings
  add constraint store_settings_minimum_order_amount_check
  check (minimum_order_amount >= 0 and minimum_order_amount <= 100000000);

update public.store_settings
set minimum_order_enabled = coalesce(minimum_order_enabled, true),
    minimum_order_amount = coalesce(minimum_order_amount, 15000)
where id = 1;
