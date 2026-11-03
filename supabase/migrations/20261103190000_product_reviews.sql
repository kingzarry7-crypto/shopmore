create table if not exists public.product_reviews (id uuid primary key default gen_random_uuid(), product_id text not null references public.products(id) on delete cascade, order_id uuid not null references public.orders(id) on delete cascade, user_id uuid not null references public.profiles(id) on delete cascade, rating integer not null check (rating between 1 and 5), title text not null check (char_length(title) between 3 and 120), body text not null check (char_length(body) between 10 and 3000), status text not null default 'pending' check (status in ('pending','approved','rejected')), helpful_count integer not null default 0, created_at timestamptz not null default now(), unique(order_id,product_id,user_id));
create index if not exists product_reviews_public_idx on public.product_reviews(product_id,created_at desc) where status='approved';
create index if not exists product_reviews_moderation_idx on public.product_reviews(status,created_at desc);
create table if not exists public.product_review_votes (review_id uuid not null references public.product_reviews(id) on delete cascade,user_id uuid not null references public.profiles(id) on delete cascade,created_at timestamptz not null default now(),primary key(review_id,user_id));
alter table public.product_reviews enable row level security;
alter table public.product_review_votes enable row level security;
revoke all on public.product_reviews,public.product_review_votes from public,anon,authenticated;
grant select,insert,update,delete on public.product_reviews,public.product_review_votes to service_role;
