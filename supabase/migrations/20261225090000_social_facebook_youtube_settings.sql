alter table public.store_settings
  add column if not exists social_facebook_url text not null default '',
  add column if not exists social_youtube_url text not null default '';
