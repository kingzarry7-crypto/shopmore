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
