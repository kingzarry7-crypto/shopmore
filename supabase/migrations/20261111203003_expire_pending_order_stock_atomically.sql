-- Atomically expire unpaid orders and release their reserved inventory.
-- The order row lock prevents a late payment confirmation from racing stock release.

create or replace function public.expire_pending_order_stock(
  p_order_id uuid,
  p_legacy_cutoff timestamptz
)
returns boolean
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_order public.orders%rowtype;
  v_item record;
begin
  select * into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found
     or v_order.status <> 'pending'
     or v_order.payment_status <> 'pending'
     or not coalesce(v_order.stock_reserved, false) then
    return false;
  end if;

  if v_order.payment_expires_at is not null then
    if v_order.payment_expires_at > now() then
      return false;
    end if;
  elsif v_order.created_at > p_legacy_cutoff then
    return false;
  end if;

  for v_item in
    select product_id, sum(quantity)::integer as quantity
    from public.order_items
    where order_id = p_order_id
    group by product_id
    order by product_id
  loop
    update public.products
    set stock = stock + v_item.quantity,
        updated_at = now()
    where id = v_item.product_id;

    if not found then
      raise exception 'Reserved product % no longer exists', v_item.product_id;
    end if;
  end loop;

  update public.orders
  set stock_reserved = false,
      payment_status = 'failed',
      status = 'cancelled',
      updated_at = now()
  where id = p_order_id;

  return true;
end;
$$;

revoke all on function public.expire_pending_order_stock(uuid, timestamptz) from public;
revoke all on function public.expire_pending_order_stock(uuid, timestamptz) from anon;
revoke all on function public.expire_pending_order_stock(uuid, timestamptz) from authenticated;
grant execute on function public.expire_pending_order_stock(uuid, timestamptz) to service_role;
