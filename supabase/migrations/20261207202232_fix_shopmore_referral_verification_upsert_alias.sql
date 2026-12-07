-- Fix the auth.users referral trigger upsert alias.
-- The live trigger previously referenced "existing" without declaring the insert target alias,
-- causing referred-account confirmation to fail before the referral could enter admin review.

create or replace function private.process_shopmore_verified_referral()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text;
  v_referrer_id uuid;
begin
  v_code := upper(trim(coalesce(new.raw_user_meta_data->>'shopmore_referral_code', '')));
  if v_code !~ '^SM[A-Z0-9]{8}$' then
    return new;
  end if;

  select p.id into v_referrer_id
  from public.profiles p
  where upper(p.referral_code) = v_code
  limit 1;

  if v_referrer_id is null or v_referrer_id = new.id then
    return new;
  end if;

  if new.confirmed_at is null then
    insert into public.customer_referrals(
      referrer_id, referred_user_id, referral_code, status, qualified_at
    ) values (
      v_referrer_id, new.id, v_code, 'pending', null
    )
    on conflict (referred_user_id) do nothing;
    return new;
  end if;

  if tg_op = 'UPDATE' and old.confirmed_at is not null then
    return new;
  end if;

  insert into public.customer_referrals as existing(
    referrer_id, referred_user_id, referral_code, status,
    qualified_at, verification_submitted_at
  ) values (
    v_referrer_id, new.id, v_code, 'awaiting_review', null, coalesce(new.confirmed_at, now())
  )
  on conflict (referred_user_id) do update
  set status = case
        when existing.status = 'pending' then 'awaiting_review'
        else existing.status
      end,
      verification_submitted_at = case
        when existing.status in ('pending', 'awaiting_review')
          then coalesce(existing.verification_submitted_at, coalesce(new.confirmed_at, now()))
        else existing.verification_submitted_at
      end,
      qualified_at = case
        when existing.status in ('pending', 'awaiting_review') then null
        else existing.qualified_at
      end
  where existing.status in ('pending', 'awaiting_review');

  return new;
end;
$$;
