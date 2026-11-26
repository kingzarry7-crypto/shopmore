-- Notify every server-allowlisted ShopMore administrator when a new customer profile is created.
-- This writes directly to the existing admin message feed, so the alert is visible
-- in Admin → Messages without relying on the customer's browser or session.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create or replace function private.notify_admin_new_customer()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  customer_details text;
begin
  customer_details := concat(
    'A new customer has created a ShopMore account.',
    E'\nName: ', coalesce(nullif(trim(new.full_name), ''), 'Not provided'),
    E'\nEmail: ', coalesce(nullif(trim(new.email), ''), 'Not provided'),
    E'\nPhone: ', coalesce(nullif(trim(new.phone), ''), 'Not provided')
  );

  insert into public.messages (user_id, title, body, created_by)
  select allowlist.user_id,
         'New customer registered',
         customer_details,
         null
  from public.admin_allowlist as allowlist;

  return new;
end;
$$;

revoke all on function private.notify_admin_new_customer() from public, anon, authenticated;

drop trigger if exists notify_admin_after_customer_profile_created on public.profiles;
create trigger notify_admin_after_customer_profile_created
after insert on public.profiles
for each row
when (new.role = 'customer')
execute function private.notify_admin_new_customer();
