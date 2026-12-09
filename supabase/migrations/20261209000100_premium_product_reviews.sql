-- Premium customer reviews: profile display, customer photos and helpful votes.
alter table public.product_reviews
  add column if not exists photos text[] not null default '{}',
  add column if not exists helpful_count integer not null default 0 check (helpful_count >= 0);

create table if not exists public.product_review_helpful_votes (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.product_reviews(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (review_id, user_id)
);

create index if not exists product_review_helpful_votes_review_idx
  on public.product_review_helpful_votes(review_id);

alter table public.product_review_helpful_votes enable row level security;
revoke all on public.product_review_helpful_votes from public, anon, authenticated;
grant all on public.product_review_helpful_votes to service_role;

create or replace function public.refresh_product_review_helpful_count()
returns trigger language plpgsql security definer set search_path = public as $$
declare target_review_id uuid;
begin
  target_review_id := case when tg_op = 'DELETE' then old.review_id else new.review_id end;
  update public.product_reviews
    set helpful_count = (
      select count(*)::integer
      from public.product_review_helpful_votes
      where review_id = target_review_id
    )
    where id = target_review_id;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

drop trigger if exists product_review_helpful_count_refresh on public.product_review_helpful_votes;
create trigger product_review_helpful_count_refresh
  after insert or delete on public.product_review_helpful_votes
  for each row execute function public.refresh_product_review_helpful_count();

revoke all on function public.refresh_product_review_helpful_count() from public, anon, authenticated;
grant execute on function public.refresh_product_review_helpful_count() to service_role;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('review-photos', 'review-photos', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists review_photos_public_read on storage.objects;
create policy review_photos_public_read on storage.objects
  for select to anon, authenticated using (bucket_id = 'review-photos');

drop policy if exists review_photos_user_insert on storage.objects;
create policy review_photos_user_insert on storage.objects
  for insert to authenticated with check (
    bucket_id = 'review-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists review_photos_user_update on storage.objects;
create policy review_photos_user_update on storage.objects
  for update to authenticated using (
    bucket_id = 'review-photos' and (storage.foldername(name))[1] = auth.uid()::text
  ) with check (
    bucket_id = 'review-photos' and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists review_photos_user_delete on storage.objects;
create policy review_photos_user_delete on storage.objects
  for delete to authenticated using (
    bucket_id = 'review-photos' and (storage.foldername(name))[1] = auth.uid()::text
  );
