alter table public.store_settings
  add column if not exists flash_text_enabled boolean not null default false,
  add column if not exists flash_text_lines text not null default E'Flash Sale\\n30% Off\\nToday Only\\nShop Now\\nshopmore.best';
