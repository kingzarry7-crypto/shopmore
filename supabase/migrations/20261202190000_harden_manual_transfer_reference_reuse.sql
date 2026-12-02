-- Prevent a submitted transfer reference from being reused by multiple
-- pending orders. Existing historical duplicates are intentionally preserved.
create unique index if not exists orders_pending_payment_reference_unique_idx
  on public.orders (upper(trim(payment_reference)))
  where payment_status = 'pending'
    and nullif(trim(payment_reference), '') is not null;

-- Prevent any reference already used in a manual verification audit from
-- being verified against another order. Existing audit rows are not rewritten.
create or replace function public.verify_manual_transfer_payment(
  p_order_id uuid,
  p_verified_by uuid,
  p_amount_received numeric,
  p_currency text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.orders%rowtype;
  v_audit public.manual_payment_verifications%rowtype;
begin
  if p_verified_by is null then
    raise exception 'Authenticated admin identity is required';
  end if;
  if p_amount_received is null or p_amount_received <= 0 then
    raise exception 'Received amount must be greater than zero';
  end if;
  if upper(coalesce(p_currency, '')) <> 'NGN' then
    raise exception 'Only NGN manual transfers can be verified';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'Order not found';
  end if;
  if v_order.payment_status <> 'pending' then
    raise exception 'Order is not awaiting payment verification';
  end if;
  if v_order.status not in ('pending', 'processing') then
    raise exception 'Order is not eligible for payment verification';
  end if;
  if v_order.payment_method <> 'opay'
     or coalesce(v_order.payment_provider, '') not in ('opay', 'palmpay') then
    raise exception 'Order is not a manual OPay or PalmPay transfer';
  end if;
  if nullif(trim(v_order.payment_reference), '') is null
     or v_order.payment_submitted_at is null then
    raise exception 'Customer has not submitted a transfer reference';
  end if;
  if exists (
    select 1
    from public.manual_payment_verifications existing
    where upper(trim(existing.payment_reference)) = upper(trim(v_order.payment_reference))
      and existing.order_id <> v_order.id
  ) then
    raise exception 'This transfer reference has already been used for another order';
  end if;
  if not coalesce(v_order.stock_reserved, false) then
    raise exception 'Order stock reservation is no longer active';
  end if;
  if upper(coalesce(v_order.currency, 'NGN')) <> 'NGN'
     or round(p_amount_received, 2) <> round(v_order.total, 2) then
    raise exception 'Received amount or currency does not match the order total';
  end if;

  insert into public.manual_payment_verifications (
    order_id, verified_by, provider, payment_reference, amount_received, currency
  ) values (
    v_order.id, p_verified_by, v_order.payment_provider,
    trim(v_order.payment_reference), round(p_amount_received, 2), 'NGN'
  ) returning * into v_audit;

  update public.orders
  set payment_status = 'paid',
      status = 'paid',
      updated_at = now()
  where id = v_order.id;

  return jsonb_build_object(
    'order_id', v_order.id,
    'status', 'paid',
    'payment_status', 'paid',
    'verification', jsonb_build_object(
      'id', v_audit.id,
      'verified_by', v_audit.verified_by,
      'provider', v_audit.provider,
      'payment_reference', v_audit.payment_reference,
      'amount_received', v_audit.amount_received,
      'currency', v_audit.currency,
      'verified_at', v_audit.verified_at
    )
  );
end;
$$;

revoke all on function public.verify_manual_transfer_payment(uuid, uuid, numeric, text) from public;
revoke all on function public.verify_manual_transfer_payment(uuid, uuid, numeric, text) from anon;
revoke all on function public.verify_manual_transfer_payment(uuid, uuid, numeric, text) from authenticated;
grant execute on function public.verify_manual_transfer_payment(uuid, uuid, numeric, text) to service_role;
