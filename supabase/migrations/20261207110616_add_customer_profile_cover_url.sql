-- Persist customer-selected account cover images.
alter table public.profiles
  add column if not exists cover_url text not null default '';
