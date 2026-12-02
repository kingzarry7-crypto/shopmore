-- Allow customers to delete their accounts without destroying financial history.
-- Completed orders and coupon redemptions remain for audit/accounting, detached from auth users.
alter table public.orders alter column user_id drop not null;
alter table public.orders drop constraint if exists orders_user_id_fkey;
alter table public.orders
  add constraint orders_user_id_fkey
  foreign key (user_id) references public.profiles(id) on delete set null;

alter table public.discount_redemptions alter column user_id drop not null;
alter table public.discount_redemptions drop constraint if exists discount_redemptions_user_id_fkey;
alter table public.discount_redemptions
  add constraint discount_redemptions_user_id_fkey
  foreign key (user_id) references auth.users(id) on delete set null;

-- Former staff/customer admin activity remains auditable without retaining a deleted auth identity.
alter table public.admin_order_notes alter column created_by drop not null;
alter table public.admin_order_notes drop constraint if exists admin_order_notes_created_by_fkey;
alter table public.admin_order_notes
  add constraint admin_order_notes_created_by_fkey
  foreign key (created_by) references auth.users(id) on delete set null;

alter table public.order_status_history alter column changed_by drop not null;
alter table public.order_status_history drop constraint if exists order_status_history_changed_by_fkey;
alter table public.order_status_history
  add constraint order_status_history_changed_by_fkey
  foreign key (changed_by) references auth.users(id) on delete set null;

-- Perform the account data cleanup and auth deletion atomically.
create or replace function public.delete_shopmore_customer_account(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if p_user_id is null then
    raise exception 'ACCOUNT_ID_REQUIRED';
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

  update public.discount_redemptions
  set user_id = null
  where user_id = p_user_id;

  update public.admin_order_notes set created_by_email = 'Deleted account' where created_by = p_user_id;\n  update public.order_status_history set changed_by_email = 'Deleted account' where changed_by = p_user_id;\n\n  delete from auth.users where id = p_user_id;
  if not found then
    raise exception 'ACCOUNT_NOT_FOUND';
  end if;
  return true;
end;
$$;

revoke all on function public.delete_shopmore_customer_account(uuid) from public, anon, authenticated;
grant execute on function public.delete_shopmore_customer_account(uuid) to service_role;

-- Keep authored support and broadcast records while detaching deleted profile references.
alter table public.messages drop constraint if exists messages_created_by_fkey;
alter table public.messages
  add constraint messages_created_by_fkey
  foreign key (created_by) references public.profiles(id) on delete set null;
alter table public.broadcasts drop constraint if exists broadcasts_created_by_fkey;
alter table public.broadcasts
  add constraint broadcasts_created_by_fkey
  foreign key (created_by) references public.profiles(id) on delete set null;
