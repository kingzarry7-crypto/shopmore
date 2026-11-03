create table if not exists public.product_reviews (
  id uuid primary key default gen_random_uuid(),
  product_id text not null references public.products(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  title text not null check (char_length(title) between 3 and 100),
  body text not null check (char_length(body) between 10 and 1200),
  verified_purchase boolean not null default false,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, user_id)
);

create index if not exists product_reviews_public_idx
  on public.product_reviews(product_id, status, created_at desc);
create index if not exists product_reviews_moderation_idx
  on public.product_reviews(status, created_at desc);

alter table public.product_reviews enable row level security;

drop policy if exists "Anyone can read approved product reviews" on public.product_reviews;
create policy "Anyone can read approved product reviews"
  on public.product_reviews for select
  using (status = 'approved');

create or replace function public.refresh_product_review_rating()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
declare
  target_product_id text;
  avg_rating numeric(3,2);
  review_count integer;
begin
  if tg_op = 'DELETE' then
    target_product_id := old.product_id;
  else
    target_product_id := new.product_id;
  end if;
  select coalesce(round(avg(rating)::numeric, 2), 0), count(*)::integer
    into avg_rating, review_count
    from public.product_reviews
    where product_id = target_product_id and status = 'approved';

  update public.products
    set rating = avg_rating, reviews = review_count
    where id = target_product_id;

  if tg_op = 'UPDATE' and old.product_id is distinct from new.product_id then
    select coalesce(round(avg(rating)::numeric, 2), 0), count(*)::integer
      into avg_rating, review_count
      from public.product_reviews
      where product_id = old.product_id and status = 'approved';
    update public.products set rating = avg_rating, reviews = review_count where id = old.product_id;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

drop trigger if exists product_reviews_refresh_rating on public.product_reviews;
create trigger product_reviews_refresh_rating
  after insert or update or delete on public.product_reviews
  for each row execute function public.refresh_product_review_rating();

grant select on public.product_reviews to anon, authenticated;
grant all on public.product_reviews to service_role;

revoke all on function public.refresh_product_review_rating() from public, anon, authenticated;
grant execute on function public.refresh_product_review_rating() to service_role;
