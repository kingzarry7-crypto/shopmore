-- Add an independent delivery lifecycle and immutable owner audit history.
-- Existing order/payment status, shipping fee, and customer/order records are preserved.

alter table public.orders
  add column if not exists delivery_status text not null default 'not_started',
  add column if not exists delivery_courier text,
  add column if not exists delivery_tracking_reference text,
  add column if not exists delivery_notes text,
  add column if not exists delivery_failure_reason text,
  add column if not exists return_reason text,
  add column if not exists delivery_updated_at timestamptz,
  add column if not exists delivery_failed_at timestamptz,
  add column if not exists delivered_at timestamptz,
  add column if not exists returned_at timestamptz;

alter table public.orders
  drop constraint if exists orders_delivery_status_check;
alter table public.orders
  add constraint orders_delivery_status_check
  check (delivery_status in (
    'not_started', 'packing', 'packed', 'dispatched', 'in_transit',
    'delivered', 'failed_delivery', 'return_requested', 'returned'
  ));

alter table public.orders
  drop constraint if exists orders_delivery_courier_length_check;
alter table public.orders
  add constraint orders_delivery_courier_length_check
  check (delivery_courier is null or char_length(delivery_courier) <= 100);

alter table public.orders
  drop constraint if exists orders_delivery_tracking_length_check;
alter table public.orders
  add constraint orders_delivery_tracking_length_check
  check (delivery_tracking_reference is null or char_length(delivery_tracking_reference) <= 120);

create table if not exists public.order_delivery_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  from_status text not null,
  to_status text not null,
  courier text,
  tracking_reference text,
  delivery_note text,
  failure_reason text,
  return_reason text,
  changed_by uuid not null references auth.users(id) on delete restrict,
  changed_by_email text not null,
  changed_at timestamptz not null default now(),
  check (from_status in (
    'not_started', 'packing', 'packed', 'dispatched', 'in_transit',
    'delivered', 'failed_delivery', 'return_requested', 'returned'
  )),
  check (to_status in (
    'not_started', 'packing', 'packed', 'dispatched', 'in_transit',
    'delivered', 'failed_delivery', 'return_requested', 'returned'
  ))
);

create index if not exists order_delivery_history_order_changed_idx
  on public.order_delivery_history (order_id, changed_at desc);

alter table public.order_delivery_history enable row level security;
revoke all on table public.order_delivery_history from public, anon, authenticated, service_role;
grant select, insert on table public.order_delivery_history to service_role;

create or replace function public.update_order_delivery_with_history(
  p_order_id uuid,
  p_delivery_status text,
  p_courier text,
  p_tracking_reference text,
  p_delivery_note text,
  p_failure_reason text,
  p_return_reason text,
  p_changed_by uuid,
  p_changed_by_email text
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
begin
  if p_changed_by is null or nullif(trim(p_changed_by_email), '') is null then
    raise exception 'Authenticated admin identity is required';
  end if;
  if p_delivery_status is null or p_delivery_status not in (
    'packing', 'packed', 'dispatched', 'in_transit',
    'delivered', 'failed_delivery', 'return_requested', 'returned'
  ) then
    raise exception 'Invalid delivery stage';
  end if;
  if char_length(coalesce(p_courier, '')) > 100
     or char_length(coalesce(p_tracking_reference, '')) > 120
     or char_length(coalesce(p_delivery_note, '')) > 1000
     or char_length(coalesce(p_failure_reason, '')) > 500
     or char_length(coalesce(p_return_reason, '')) > 500 then
    raise exception 'Delivery details exceed the allowed length';
  end if;
  if p_delivery_status = 'failed_delivery'
     and char_length(trim(coalesce(p_failure_reason, ''))) < 3 then
    raise exception 'A failure reason of at least 3 characters is required';
  end if;
  if p_delivery_status = 'return_requested'
     and char_length(trim(coalesce(p_return_reason, ''))) < 3 then
    raise exception 'A return reason of at least 3 characters is required';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'Order not found';
  end if;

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

  if p_delivery_status in ('dispatched', 'in_transit') and nullif(v_courier, '') is null then
    raise exception 'Courier or delivery service is required before dispatch';
  end if;
  if v_order.delivery_status = p_delivery_status
     and p_courier is null and p_tracking_reference is null
     and p_delivery_note is null and p_failure_reason is null and p_return_reason is null then
    return jsonb_build_object('changed', false, 'order_id', v_order.id, 'delivery_status', v_order.delivery_status);
  end if;

  update public.orders
  set delivery_status = p_delivery_status,
      delivery_courier = v_courier,
      delivery_tracking_reference = v_tracking,
      delivery_notes = coalesce(nullif(trim(p_delivery_note), ''), delivery_notes),
      delivery_failure_reason = case
        when p_delivery_status = 'failed_delivery' then coalesce(nullif(trim(p_failure_reason), ''), delivery_failure_reason)
        when p_delivery_status = 'dispatched' then null
        else delivery_failure_reason
      end,
      return_reason = case
        when p_delivery_status = 'return_requested' then trim(p_return_reason)
        else return_reason
      end,
      delivery_updated_at = now(),
      delivery_failed_at = case when p_delivery_status = 'failed_delivery' then now()
                                when p_delivery_status = 'dispatched' then null
                                else delivery_failed_at end,
      delivered_at = case when p_delivery_status = 'delivered' and v_order.delivery_status <> 'delivered' then now() else delivered_at end,
      returned_at = case when p_delivery_status = 'returned' and v_order.delivery_status <> 'returned' then now() else returned_at end
  where id = v_order.id;

  insert into public.order_delivery_history (
    order_id, from_status, to_status, courier, tracking_reference,
    delivery_note, failure_reason, return_reason, changed_by, changed_by_email
  ) values (
    v_order.id, v_order.delivery_status, p_delivery_status, v_courier, v_tracking,
    nullif(trim(p_delivery_note), ''), nullif(trim(p_failure_reason), ''),
    nullif(trim(p_return_reason), ''), p_changed_by, lower(trim(p_changed_by_email))
  ) returning * into v_history;

  return jsonb_build_object(
    'changed', true,
    'order_id', v_order.id,
    'from_status', v_history.from_status,
    'delivery_status', v_history.to_status,
    'courier', v_history.courier,
    'tracking_reference', v_history.tracking_reference,
    'changed_by_email', v_history.changed_by_email,
    'changed_at', v_history.changed_at
  );
end;
$$;

revoke all on function public.update_order_delivery_with_history(uuid, text, text, text, text, text, text, uuid, text) from public;
revoke all on function public.update_order_delivery_with_history(uuid, text, text, text, text, text, text, uuid, text) from anon;
revoke all on function public.update_order_delivery_with_history(uuid, text, text, text, text, text, text, uuid, text) from authenticated;
grant execute on function public.update_order_delivery_with_history(uuid, text, text, text, text, text, text, uuid, text) to service_role;
