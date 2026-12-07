-- Customer account cover photos use the existing owner-scoped profile-avatars bucket.
alter table public.profiles add column if not exists cover_url text not null default '';
