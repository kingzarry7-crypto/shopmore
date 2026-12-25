alter table public.store_settings
  add column if not exists gadget_spotlight_enabled boolean not null default true,
  add column if not exists gadget_spotlight_product_ids jsonb;

alter table public.store_settings
  drop constraint if exists store_settings_gadget_spotlight_product_ids_check;

alter table public.store_settings
  add constraint store_settings_gadget_spotlight_product_ids_check
  check (
    gadget_spotlight_product_ids is null
    or (
      jsonb_typeof(gadget_spotlight_product_ids) = 'array'
      and jsonb_array_length(gadget_spotlight_product_ids) <= 3
    )
  );

comment on column public.store_settings.gadget_spotlight_product_ids is
  'Ordered product IDs selected by administrators for the homepage Gadget Spotlight. NULL preserves legacy automatic selection; an empty array explicitly clears the spotlight.';
