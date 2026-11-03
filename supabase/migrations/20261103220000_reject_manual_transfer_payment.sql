-- Rejecting an unpaid manual transfer, cancelling its order, releasing reserved stock,
-- and notifying the customer must succeed or fail as one PostgreSQL transaction.

create table if not exists public.manual_payment_rejections (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete restrict,
  rejected_by uuid not null references auth.users(id) on delete restrict,
  rejected_by_email text not null,
  provider text not null check (provider in ('opay', 'palmpay')),
  payment_reference text,
  reason text not null check (char_length(trim(reason)) between 1 and 1000),
  rejected_at timestamptz not null default now()
);

create index if not exists manual_payment_rejections_order_idx
  on public.manual_payment_rejections (order_id, rejected_at desc);

alter table public.manual_payment_rejections enable row level security;
revoke all on table public.manual_payment_rejections from public, anon, authenticated;
grant select, insert on table public.manual_payment_rejections to service_role;

create or replace function public.reject_manual_transfer_payment(
  p_order_id uuid,
  p_rejected_by uuid,
  p_rejected_by_email text,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.orders%rowtype;
  v_rejection public.manual_payment_rejections%rowtype;
  v_reason text := trim(coalesce(p_reason, ''));
begin
  if p_rejected_by is null or nullif(trim(p_rejected_by_email), '') is null then
    raise exception 'Authenticated admin identity is required';
  end if;
  if char_length(v_reason) not between 1 and 1000 then
    raise exception 'A cancellation reason between 1 and 1,000 characters is required';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'Order not found';
  end if;
  if v_order.payment_status <> 'pending' then
    raise exception 'Only unpaid orders awaiting verification can be rejected';
  end if;
  if v_order.status not in ('pending', 'processing') then
    raise exception 'Only pending or processing orders can be cancelled for rejected payment';
  end if;
  if v_order.payment_method <> 'opay'
     or coalesce(v_order.payment_provider, '') not in ('opay', 'palmpay') then
    raise exception 'This action is only for manual OPay or PalmPay transfers';
  end if;

  -- release_order_stock is idempotent and refuses to release stock after payment.
  if coalesce(v_order.stock_reserved, false) then
    perform public.release_order_stock(v_order.id);
  end if;

  update public.orders
  set status = 'cancelled',
      payment_status = 'failed',
      updated_at = now()
  where id = v_order.id;

  insert into public.manual_payment_rejections (
    order_id, rejected_by, rejected_by_email, provider, payment_reference, reason
  ) values (
    v_order.id, p_rejected_by, lower(trim(p_rejected_by_email)),
    v_order.payment_provider, v_order.payment_reference, v_reason
  ) returning * into v_rejection;

  insert into public.order_status_history (
    order_id, from_status, to_status, changed_by, changed_by_email
  ) values (
    v_order.id, v_order.status, 'cancelled', p_rejected_by, lower(trim(p_rejected_by_email))
  );

  insert into public.admin_order_notes (
    order_id, note, created_by, created_by_email
  ) values (
    v_order.id, 'Manual payment rejected and order cancelled. Reason: ' || v_reason,
    p_rejected_by, lower(trim(p_rejected_by_email))
  );

  insert into public.messages (user_id, title, body, created_by)
  values (
    v_order.user_id,
    'Order cancelled — payment not confirmed',
    'Your order #' || upper(left(replace(v_order.id::text, '-', ''), 8)) ||
    ' has been cancelled because the ' || upper(v_order.payment_provider) ||
    ' transfer was not confirmed. Reason: ' || v_reason ||
    '. Your payment was not marked as paid. If you already sent the money, please contact ShopMore support with your transfer reference.',
    p_rejected_by
  );

  return jsonb_build_object(
    'order_id', v_order.id,
    'status', 'cancelled',
    'payment_status', 'failed',
    'stock_released', coalesce(v_order.stock_reserved, false),
    'rejection', jsonb_build_object(
      'id', v_rejection.id,
      'reason', v_rejection.reason,
      'rejected_by', v_rejection.rejected_by,
      'rejected_by_email', v_rejection.rejected_by_email,
      'rejected_at', v_rejection.rejected_at
    ),
    'customer_notified', true
  );
end;
$$;

revoke all on function public.reject_manual_transfer_payment(uuid, uuid, text, text) from public;
revoke all on function public.reject_manual_transfer_payment(uuid, uuid, text, text) from anon;
revoke all on function public.reject_manual_transfer_payment(uuid, uuid, text, text) from authenticated;
grant execute on function public.reject_manual_transfer_payment(uuid, uuid, text, text) to service_role;
