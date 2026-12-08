-- Preserve referral decision history when a customer or administrator account is deleted.
-- Keep the event and its decision metadata; detach identities that no longer exist.

alter table public.customer_referral_review_events
  alter column referral_id drop not null,
  alter column referrer_id drop not null,
  alter column referred_user_id drop not null,
  alter column actor_admin_id drop not null;

alter table public.customer_referral_review_events
  drop constraint if exists customer_referral_review_events_referral_id_fkey,
  drop constraint if exists customer_referral_review_events_referrer_id_fkey,
  drop constraint if exists customer_referral_review_events_referred_user_id_fkey,
  drop constraint if exists customer_referral_review_events_actor_admin_id_fkey;

alter table public.customer_referral_review_events
  add constraint customer_referral_review_events_referral_id_fkey
    foreign key (referral_id) references public.customer_referrals(id) on delete set null,
  add constraint customer_referral_review_events_referrer_id_fkey
    foreign key (referrer_id) references auth.users(id) on delete set null,
  add constraint customer_referral_review_events_referred_user_id_fkey
    foreign key (referred_user_id) references auth.users(id) on delete set null,
  add constraint customer_referral_review_events_actor_admin_id_fkey
    foreign key (actor_admin_id) references public.profiles(id) on delete set null;

comment on table public.customer_referral_review_events is
  'Append-only referral decisions. Account deletion detaches user references but retains decision, reason, and timestamp.';

-- Preserve promotion redemption accounting when the customer's identity is removed.
alter table public.promotion_redemptions alter column user_id drop not null;
alter table public.promotion_redemptions drop constraint if exists promotion_redemptions_user_id_fkey;
alter table public.promotion_redemptions
  add constraint promotion_redemptions_user_id_fkey
  foreign key (user_id) references auth.users(id) on delete set null;

-- Protect every allowlisted or admin-role identity, not only the configured owner email.
create or replace function private.delete_shopmore_customer_account(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
begin
  if coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), current_setting('request.jwt.claims', true)::json ->> 'role') is distinct from 'service_role' then
    raise exception 'SERVICE_ROLE_REQUIRED';
  end if;
  if p_user_id is null then
    raise exception 'ACCOUNT_ID_REQUIRED';
  end if;

  if exists (select 1 from public.admin_allowlist where user_id = p_user_id)
     or exists (select 1 from public.profiles where id = p_user_id and role = 'admin') then
    raise exception 'ADMIN_ACCOUNT_REQUIRES_SUPPORT';
  end if;

  if exists (select 1 from public.seller_accounts where user_id = p_user_id) then
    raise exception 'SELLER_ACCOUNT_REQUIRES_SUPPORT';
  end if;

  -- B2B orders are financial/business records and must be resolved by support first.
  if exists (select 1 from public.supplier_b2b_orders where buyer_user_id = p_user_id) then
    raise exception 'B2B_ORDERS_REQUIRE_SUPPORT';
  end if;

  if exists (
    select 1 from public.orders
    where user_id = p_user_id
      and status in ('pending', 'paid', 'processing', 'shipped')
  ) then
    raise exception 'OPEN_ORDERS';
  end if;

  update public.orders
  set user_id = null,
      first_name = 'Deleted',
      last_name = 'Customer',
      phone = '',
      email = 'deleted@account.invalid',
      address = '[deleted]',
      city = '[deleted]',
      state = '[deleted]'
  where user_id = p_user_id;

  update public.discount_redemptions set user_id = null where user_id = p_user_id;
  update public.promotion_redemptions set user_id = null where user_id = p_user_id;

  update public.admin_order_notes set created_by_email = 'Deleted account' where created_by = p_user_id;
  update public.order_status_history set changed_by_email = 'Deleted account' where changed_by = p_user_id;
  update public.inventory_adjustments set adjusted_by_email = 'Deleted account' where adjusted_by = p_user_id;
  update public.order_delivery_history set changed_by_email = 'Deleted account' where changed_by = p_user_id;
  update public.manual_payment_rejections set rejected_by_email = 'Deleted account' where rejected_by = p_user_id;
  update public.variant_inventory_adjustments set adjusted_by_email = 'Deleted account' where adjusted_by = p_user_id;

  delete from auth.users where id = p_user_id;
  if not found then
    raise exception 'ACCOUNT_NOT_FOUND';
  end if;
  return true;
end;
$$;

revoke all on function private.delete_shopmore_customer_account(uuid) from public, anon, authenticated;
grant execute on function private.delete_shopmore_customer_account(uuid) to service_role;
