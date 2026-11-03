-- Records refunds that have already been sent externally by the store owner.
-- This migration never initiates a bank or wallet transfer.
create table if not exists public.order_refunds (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  refunded_by uuid not null references auth.users(id) on delete restrict,
  amount numeric(12,2) not null check (amount > 0),
  currency text not null check (currency = 'NGN'),
  external_reference text not null check (char_length(trim(external_reference)) between 3 and 120),
  reason text not null check (char_length(trim(reason)) between 1 and 1000),
  refunded_at timestamptz not null default now(),
  unique (order_id, external_reference)
);

create index if not exists order_refunds_order_refunded_idx
  on public.order_refunds (order_id, refunded_at desc);

alter table public.order_refunds enable row level security;
revoke all on table public.order_refunds from public, anon, authenticated;
grant select, insert on table public.order_refunds to service_role;

create or replace function public.record_manual_refund(
  p_order_id uuid,
  p_refunded_by uuid,
  p_amount numeric,
  p_currency text,
  p_external_reference text,
  p_reason text,
  p_refund_sent boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.orders%rowtype;
  v_prior numeric(12,2);
  v_total numeric(12,2);
  v_remaining numeric(12,2);
  v_refund public.order_refunds%rowtype;
  v_status text;
begin
  if p_refunded_by is null then raise exception 'Authenticated owner identity is required'; end if;
  if p_refund_sent is distinct from true then raise exception 'Refund must be sent externally before it can be recorded'; end if;
  if p_amount is null or p_amount <= 0 or round(p_amount, 2) <> p_amount then raise exception 'Refund amount must be positive with at most two decimal places'; end if;
  if upper(coalesce(p_currency, '')) <> 'NGN' then raise exception 'Only NGN refunds are supported'; end if;
  if nullif(trim(p_external_reference), '') is null then raise exception 'External refund reference is required'; end if;
  if nullif(trim(p_reason), '') is null then raise exception 'Refund reason is required'; end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;
  if v_order.payment_status <> 'paid' then raise exception 'Only paid orders can be refunded'; end if;
  if upper(coalesce(v_order.currency, 'NGN')) <> 'NGN' then raise exception 'Order currency is not supported'; end if;

  select coalesce(sum(amount), 0) into v_prior
  from public.order_refunds where order_id = p_order_id;
  v_total := round(coalesce(v_order.total, 0), 2);
  v_remaining := round(v_total - v_prior, 2);
  if p_amount > v_remaining then raise exception 'Refund exceeds the remaining refundable balance'; end if;

  insert into public.order_refunds (
    order_id, refunded_by, amount, currency, external_reference, reason
  ) values (
    p_order_id, p_refunded_by, round(p_amount, 2), 'NGN',
    trim(p_external_reference), trim(p_reason)
  ) returning * into v_refund;

  if round(v_prior + p_amount, 2) = v_total then
    update public.orders set payment_status = 'refunded', updated_at = now() where id = p_order_id;
    v_status := 'refunded';
  else
    v_status := 'paid';
  end if;

  return jsonb_build_object(
    'order_id', p_order_id,
    'payment_status', v_status,
    'refund', jsonb_build_object(
      'id', v_refund.id, 'amount', v_refund.amount, 'currency', v_refund.currency,
      'external_reference', v_refund.external_reference, 'reason', v_refund.reason,
      'refunded_by', v_refund.refunded_by, 'refunded_at', v_refund.refunded_at
    ),
    'refunded_total', round(v_prior + p_amount, 2),
    'remaining_refundable', round(v_total - v_prior - p_amount, 2)
  );
end;
$$;

revoke all on function public.record_manual_refund(uuid, uuid, numeric, text, text, text, boolean) from public;
revoke all on function public.record_manual_refund(uuid, uuid, numeric, text, text, text, boolean) from anon;
revoke all on function public.record_manual_refund(uuid, uuid, numeric, text, text, text, boolean) from authenticated;
grant execute on function public.record_manual_refund(uuid, uuid, numeric, text, text, text, boolean) to service_role;
