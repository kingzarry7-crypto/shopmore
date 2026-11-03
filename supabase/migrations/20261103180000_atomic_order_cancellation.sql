-- Keep cancellation, reserved-stock release, and status audit in one transaction.
-- PostgreSQL function execution is atomic: any failure rolls back all three changes.

create or replace function public.update_order_fulfilment_with_history(
  p_order_id uuid,
  p_status text,
  p_changed_by uuid,
  p_changed_by_email text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.orders%rowtype;
  v_history public.order_status_history%rowtype;
begin
  if p_changed_by is null or nullif(trim(p_changed_by_email), '') is null then
    raise exception 'Authenticated admin identity is required';
  end if;
  if p_status not in ('pending', 'processing', 'shipped', 'delivered', 'cancelled') then
    raise exception 'Invalid fulfilment status';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'Order not found';
  end if;

  if v_order.status = p_status then
    return jsonb_build_object('changed', false, 'order_id', v_order.id, 'status', v_order.status);
  end if;

  -- Stock release and status/audit writes share this transaction. The stock
  -- helper is idempotent and refuses to release stock for paid orders.
  if p_status = 'cancelled' and coalesce(v_order.stock_reserved, false)
     and v_order.payment_status <> 'paid' then
    perform public.release_order_stock(v_order.id);
  end if;

  update public.orders
  set status = p_status,
      updated_at = now()
  where id = v_order.id;

  insert into public.order_status_history (
    order_id, from_status, to_status, changed_by, changed_by_email
  ) values (
    v_order.id, v_order.status, p_status, p_changed_by, lower(trim(p_changed_by_email))
  ) returning * into v_history;

  return jsonb_build_object(
    'changed', true,
    'order_id', v_order.id,
    'from_status', v_history.from_status,
    'to_status', p_status,
    'changed_by', v_history.changed_by,
    'changed_by_email', v_history.changed_by_email,
    'changed_at', v_history.changed_at
  );
end;
$$;

revoke all on function public.update_order_fulfilment_with_history(uuid, text, uuid, text) from public;
revoke all on function public.update_order_fulfilment_with_history(uuid, text, uuid, text) from anon;
revoke all on function public.update_order_fulfilment_with_history(uuid, text, uuid, text) from authenticated;
grant execute on function public.update_order_fulfilment_with_history(uuid, text, uuid, text) to service_role;
