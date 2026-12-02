-- Atomically replace a customer's default delivery address.
-- The API supplies user_id only after verifying the authenticated Supabase session.
create or replace function public.set_customer_default_address(
  p_user_id uuid,
  p_address_id uuid,
  p_label text,
  p_recipient_name text,
  p_phone text,
  p_address text,
  p_city text,
  p_state text
)
returns setof public.customer_addresses
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_address public.customer_addresses;
begin
  if p_user_id is null then
    raise exception 'Authenticated customer is required' using errcode = '22023';
  end if;

  if nullif(btrim(p_recipient_name), '') is null
     or nullif(btrim(p_phone), '') is null
     or nullif(btrim(p_address), '') is null
     or nullif(btrim(p_city), '') is null
     or nullif(btrim(p_state), '') is null then
    raise exception 'Required delivery address fields are missing' using errcode = '22023';
  end if;

  -- Serialize concurrent default changes for this customer.
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));

  -- This clear and the following insert/update commit or roll back together.
  update public.customer_addresses
     set is_default = false,
         updated_at = now()
   where user_id = p_user_id
     and is_default = true;

  if p_address_id is null then
    insert into public.customer_addresses (
      user_id, label, recipient_name, phone, address, city, state, is_default
    ) values (
      p_user_id,
      coalesce(nullif(btrim(p_label), ''), 'Home'),
      btrim(p_recipient_name),
      btrim(p_phone),
      btrim(p_address),
      btrim(p_city),
      btrim(p_state),
      true
    )
    returning * into v_address;
  else
    update public.customer_addresses
       set label = coalesce(nullif(btrim(p_label), ''), 'Home'),
           recipient_name = btrim(p_recipient_name),
           phone = btrim(p_phone),
           address = btrim(p_address),
           city = btrim(p_city),
           state = btrim(p_state),
           is_default = true,
           updated_at = now()
     where id = p_address_id
       and user_id = p_user_id
    returning * into v_address;

    if not found then
      raise exception 'Saved address not found' using errcode = 'P0002';
    end if;
  end if;

  return next v_address;
  return;
end;
$$;

revoke all on function public.set_customer_default_address(uuid, uuid, text, text, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.set_customer_default_address(uuid, uuid, text, text, text, text, text, text)
  to service_role;
