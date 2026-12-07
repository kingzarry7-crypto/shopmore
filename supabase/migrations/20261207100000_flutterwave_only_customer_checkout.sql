-- Restrict all new ShopMore customer orders to Flutterwave.
-- Historical manual-transfer orders remain readable for records, but cannot be
-- newly created, submitted for manual verification, or approved by an admin.

create or replace function public.enforce_flutterwave_only_customer_orders()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if new.payment_method is distinct from 'flutterwave'
     or new.payment_provider is distinct from 'flutterwave' then
    raise exception 'Flutterwave is the only supported ShopMore customer checkout payment provider';
  end if;

  if tg_op = 'INSERT' then
    -- Payment authorization must happen after the order exists and Flutterwave
    -- independently confirms the exact transaction. Never insert a paid order.
    new.status := 'pending';
    new.payment_status := 'pending';
    new.payment_reference := null;
    new.payment_submitted_at := null;
    new.opay_reference := null;
    new.opay_order_no := null;
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_flutterwave_only_customer_orders on public.orders;
create trigger enforce_flutterwave_only_customer_orders
before insert or update of payment_method, payment_provider
on public.orders
for each row
execute function public.enforce_flutterwave_only_customer_orders();

-- These SECURITY DEFINER routines previously allowed the service role to
-- approve or reject customer-submitted manual transfers. Disable that path.
revoke all on function public.verify_manual_transfer_payment(uuid, uuid, numeric, text)
  from public, anon, authenticated, service_role;
revoke all on function public.reject_manual_transfer_payment(uuid, uuid, text, text)
  from public, anon, authenticated, service_role;
