alter table public.store_settings
  add column if not exists popup_enabled boolean not null default false,
  add column if not exists popup_image_url text not null default '',
  add column if not exists popup_eyebrow text not null default 'SHOPMORE EXCLUSIVE',
  add column if not exists popup_title text not null default 'Discover Something Special',
  add column if not exists popup_description text not null default 'Explore our latest collections of fashion, electronics, beauty and everyday essentials. Find something you love at ShopMore.',
  add column if not exists popup_button_label text not null default 'Explore ShopMore',
  add column if not exists popup_button_url text not null default '/#products',
  add column if not exists popup_starts_at timestamptz,
  add column if not exists popup_ends_at timestamptz,
  add column if not exists popup_delay_seconds integer not null default 2,
  add column if not exists popup_repeat_days integer not null default 1;

alter table public.store_settings
  add constraint store_settings_popup_delay_seconds_check check (popup_delay_seconds between 0 and 60),
  add constraint store_settings_popup_repeat_days_check check (popup_repeat_days between 0 and 30);
