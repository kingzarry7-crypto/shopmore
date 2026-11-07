alter table public.store_settings
  add column if not exists social_tiktok_url text not null default '',
  add column if not exists social_instagram_url text not null default '',
  add column if not exists social_x_url text not null default '';
