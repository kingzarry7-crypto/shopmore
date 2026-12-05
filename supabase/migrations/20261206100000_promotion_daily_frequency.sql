alter table public.store_settings
  add column if not exists flash_text_enabled boolean not null default false,
  add column if not exists flash_text_lines text not null default E'Flash Sale\\n30% Off\\nToday Only\\nShop Now\\nshopmore.best',
  add column if not exists popup_max_per_day integer not null default 1,
  add column if not exists flash_text_max_per_day integer not null default 1;

alter table public.store_settings
  add constraint store_settings_popup_max_per_day_check check (popup_max_per_day between 1 and 10),
  add constraint store_settings_flash_text_max_per_day_check check (flash_text_max_per_day between 1 and 10);
