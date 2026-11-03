-- Owner-only order notes and immutable fulfilment status history.
-- Additive only: existing orders and payment records are not modified.

create table if not exists public.admin_order_notes (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  note text not null check (char_length(trim(note)) between 1 and 4000),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_by_email text not null,
  created_at timestamptz not null default now()
);

create index if not exists admin_order_notes_order_created_idx
  on public.admin_order_notes (order_id, created_at desc);

create table if not exists public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  from_status text,
  to_status text not null check (to_status in ('pending', 'paid', 'processing', 'shipped', 'delivered', 'cancelled')),
  changed_by uuid not null references auth.users(id) on delete restrict,
  changed_by_email text not null,
  changed_at timestamptz not null default now()
);

create index if not exists order_status_history_order_changed_idx
  on public.order_status_history (order_id, changed_at desc);

alter table public.admin_order_notes enable row level security;
alter table public.order_status_history enable row level security;

revoke all on table public.admin_order_notes from public, anon, authenticated;
revoke all on table public.order_status_history from public, anon, authenticated;
grant select, insert on table public.admin_order_notes to service_role;
grant select on table public.order_status_history to service_role;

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
    'to_status', v_history.to_status,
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
