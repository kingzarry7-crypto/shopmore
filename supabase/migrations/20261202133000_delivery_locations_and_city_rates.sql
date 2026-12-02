-- Track the parcel's current named stop independently of its delivery stage.
-- Configure per-city delivery fees in store_settings.delivery_areas (JSONB).
alter table public.orders add column if not exists delivery_location text;
alter table public.order_delivery_history add column if not exists delivery_location text;

alter table public.orders drop constraint if exists orders_delivery_location_length_check;
alter table public.orders add constraint orders_delivery_location_length_check
  check (delivery_location is null or char_length(delivery_location) <= 160);
alter table public.order_delivery_history drop constraint if exists order_delivery_history_location_length_check;
alter table public.order_delivery_history add constraint order_delivery_history_location_length_check
  check (delivery_location is null or char_length(delivery_location) <= 160);

create or replace function public.update_order_delivery_with_location_and_history(
  p_order_id uuid,
  p_delivery_status text,
  p_courier text,
  p_tracking_reference text,
  p_delivery_note text,
  p_failure_reason text,
  p_return_reason text,
  p_changed_by uuid,
  p_changed_by_email text,
  p_current_location text
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_order public.orders%rowtype;
  v_history public.order_delivery_history%rowtype;
  v_courier text;
  v_tracking text;
  v_location text;
begin
  if p_changed_by is null or nullif(trim(p_changed_by_email), '') is null then
    raise exception 'Authenticated admin identity is required';
  end if;
  if p_delivery_status is null or p_delivery_status not in (
    'packing', 'packed', 'dispatched', 'in_transit',
    'delivered', 'failed_delivery', 'return_requested', 'returned'
  ) then raise exception 'Invalid delivery stage'; end if;
  if char_length(coalesce(p_courier, '')) > 100
     or char_length(coalesce(p_tracking_reference, '')) > 120
     or char_length(coalesce(p_delivery_note, '')) > 1000
     or char_length(coalesce(p_failure_reason, '')) > 500
     or char_length(coalesce(p_return_reason, '')) > 500
     or char_length(coalesce(p_current_location, '')) > 160 then
    raise exception 'Delivery details exceed the allowed length';
  end if;
  if p_delivery_status = 'failed_delivery' and char_length(trim(coalesce(p_failure_reason, ''))) < 3 then
    raise exception 'A failure reason of at least 3 characters is required';
  end if;
  if p_delivery_status = 'return_requested' and char_length(trim(coalesce(p_return_reason, ''))) < 3 then
    raise exception 'A return reason of at least 3 characters is required';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;
  if p_delivery_status in ('dispatched', 'in_transit', 'delivered')
     and v_order.payment_method = 'opay'
     and v_order.payment_provider in ('opay', 'palmpay')
     and v_order.payment_status <> 'paid' then
    raise exception 'Verify the manual transfer before dispatch or delivery';
  end if;

  if not (
    (v_order.delivery_status = 'not_started' and p_delivery_status = 'packing') or
    (v_order.delivery_status = 'packing' and p_delivery_status = 'packed') or
    (v_order.delivery_status = 'packed' and p_delivery_status = 'dispatched') or
    (v_order.delivery_status = 'dispatched' and p_delivery_status in ('in_transit', 'failed_delivery')) or
    (v_order.delivery_status = 'in_transit' and p_delivery_status in ('delivered', 'failed_delivery')) or
    (v_order.delivery_status = 'failed_delivery' and p_delivery_status in ('dispatched', 'return_requested')) or
    (v_order.delivery_status = 'delivered' and p_delivery_status = 'return_requested') or
    (v_order.delivery_status = 'return_requested' and p_delivery_status = 'returned')
  ) and v_order.delivery_status <> p_delivery_status then
    raise exception 'Invalid delivery transition: % to %', v_order.delivery_status, p_delivery_status;
  end if;

  v_courier := coalesce(nullif(trim(p_courier), ''), v_order.delivery_courier);
  v_tracking := coalesce(nullif(trim(p_tracking_reference), ''), v_order.delivery_tracking_reference);
  v_location := coalesce(nullif(trim(p_current_location), ''), v_order.delivery_location);

  if p_delivery_status in ('dispatched', 'in_transit') and nullif(v_courier, '') is null then
    raise exception 'Courier or delivery service is required before dispatch';
  end if;
  if v_order.delivery_status = p_delivery_status
     and p_courier is null and p_tracking_reference is null
     and p_delivery_note is null and p_failure_reason is null and p_return_reason is null
     and v_location is not distinct from v_order.delivery_location then
    return jsonb_build_object('changed', false, 'order_id', v_order.id, 'delivery_status', v_order.delivery_status);
  end if;

  update public.orders
  set delivery_status = p_delivery_status,
      delivery_courier = v_courier,
      delivery_tracking_reference = v_tracking,
      delivery_location = v_location,
      delivery_notes = coalesce(nullif(trim(p_delivery_note), ''), delivery_notes),
      delivery_failure_reason = case
        when p_delivery_status = 'failed_delivery' then coalesce(nullif(trim(p_failure_reason), ''), delivery_failure_reason)
        when p_delivery_status = 'dispatched' then null else delivery_failure_reason end,
      return_reason = case when p_delivery_status = 'return_requested' then trim(p_return_reason) else return_reason end,
      delivery_updated_at = now(),
      delivery_failed_at = case when p_delivery_status = 'failed_delivery' then now()
                                when p_delivery_status = 'dispatched' then null else delivery_failed_at end,
      delivered_at = case when p_delivery_status = 'delivered' and v_order.delivery_status <> 'delivered' then now() else delivered_at end,
      returned_at = case when p_delivery_status = 'returned' and v_order.delivery_status <> 'returned' then now() else returned_at end
  where id = v_order.id;

  insert into public.order_delivery_history (
    order_id, from_status, to_status, courier, tracking_reference, delivery_location,
    delivery_note, failure_reason, return_reason, changed_by, changed_by_email
  ) values (
    v_order.id, v_order.delivery_status, p_delivery_status, v_courier, v_tracking, v_location,
    nullif(trim(p_delivery_note), ''), nullif(trim(p_failure_reason), ''),
    nullif(trim(p_return_reason), ''), p_changed_by, lower(trim(p_changed_by_email))
  ) returning * into v_history;

  return jsonb_build_object(
    'changed', true, 'order_id', v_order.id,
    'from_status', v_history.from_status, 'delivery_status', v_history.to_status,
    'courier', v_history.courier, 'tracking_reference', v_history.tracking_reference,
    'delivery_location', v_history.delivery_location,
    'changed_by_email', v_history.changed_by_email, 'changed_at', v_history.changed_at
  );
end;
$$;

revoke all on function public.update_order_delivery_with_location_and_history(uuid, text, text, text, text, text, text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.update_order_delivery_with_location_and_history(uuid, text, text, text, text, text, text, uuid, text, text) to service_role;
