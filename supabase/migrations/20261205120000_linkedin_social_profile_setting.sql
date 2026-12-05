alter table public.store_settings
  add column if not exists social_linkedin_url text not null default '';
