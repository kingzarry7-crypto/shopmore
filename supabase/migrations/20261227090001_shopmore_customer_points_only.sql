-- Loyalty points are a customer benefit, not an administrative account benefit.
-- Keep the signup trigger customer-only and remove any prior backfill award
-- from profiles which are not customers.

create or replace function public.shopmore_award_signup_points()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role = 'customer' then
    insert into public.shopmore_points_ledger(user_id, points_delta, source_type, source_key, description)
    values (new.id, 100, 'signup', 'signup:welcome', 'Welcome to ShopMore')
    on conflict (user_id, source_key) do nothing;
    perform public.shopmore_maybe_unlock_vip(new.id);
  end if;
  return new;
end;
$$;

revoke all on function public.shopmore_award_signup_points() from public, anon, authenticated;

delete from public.shopmore_points_ledger l
using public.profiles p
where l.user_id = p.id
  and l.source_type = 'signup'
  and l.source_key = 'signup:welcome'
  and p.role is distinct from 'customer';
