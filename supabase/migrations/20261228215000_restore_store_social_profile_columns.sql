-- Keep the Store Settings form and the production store_settings schema in sync.
-- The admin form submits all settings together, including Facebook and YouTube URLs.
alter table public.store_settings
  add column if not exists social_facebook_url text not null default '',
  add column if not exists social_youtube_url text not null default '';
