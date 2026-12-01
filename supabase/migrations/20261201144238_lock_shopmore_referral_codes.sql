-- Referral codes are permanent identifiers; customers cannot rewrite them.
create or replace function private.prevent_shopmore_referral_code_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.referral_code is distinct from old.referral_code then
    raise exception 'ShopMore referral codes cannot be changed';
  end if;
  return new;
end;
$$;
revoke all on function private.prevent_shopmore_referral_code_change() from public, anon, authenticated;
drop trigger if exists profiles_prevent_shopmore_referral_code_change on public.profiles;
create trigger profiles_prevent_shopmore_referral_code_change
before update of referral_code on public.profiles
for each row execute function private.prevent_shopmore_referral_code_change();
