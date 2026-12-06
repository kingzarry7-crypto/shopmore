-- Restricted B2B operational incident register with append-only event history.
-- Incident records track ownership and response only; they never change orders, payments or settlement state.

create table if not exists public.supplier_b2b_incidents (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 5 and 180),
  description text not null check (char_length(btrim(description)) between 10 and 4000),
  severity text not null default 'p2'
    check (severity in ('p0','p1','p2','p3')),
  category text not null
    check (category in (
      'buyer_support','supplier','fulfilment','payment_verification','dispute',
      'settlement','security','data_integrity','platform','other'
    )),
  status text not null default 'open'
    check (status in ('open','investigating','monitoring','resolved','closed')),
  related_order_id uuid references public.supplier_b2b_orders(id) on delete set null,
  related_supplier_id uuid references public.seller_accounts(user_id) on delete set null,
  assigned_admin_id uuid references public.profiles(id) on delete set null,
  opened_by uuid references public.profiles(id) on delete set null,
  next_update_at timestamptz,
  resolved_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'resolved' or resolved_at is not null),
  check (status <> 'closed' or closed_at is not null)
);

create index if not exists supplier_b2b_incidents_status_idx
  on public.supplier_b2b_incidents(status, severity, updated_at desc);
create index if not exists supplier_b2b_incidents_assigned_idx
  on public.supplier_b2b_incidents(assigned_admin_id, status, next_update_at);
create index if not exists supplier_b2b_incidents_order_idx
  on public.supplier_b2b_incidents(related_order_id, created_at desc);
create index if not exists supplier_b2b_incidents_supplier_idx
  on public.supplier_b2b_incidents(related_supplier_id, created_at desc);

create table if not exists public.supplier_b2b_incident_events (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid not null references public.supplier_b2b_incidents(id) on delete restrict,
  actor_user_id uuid references public.profiles(id) on delete set null,
  event_type text not null
    check (event_type in ('opened','case_updated')),
  from_status text,
  to_status text not null,
  note text not null default '' check (char_length(note)<=2000),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists supplier_b2b_incident_events_history_idx
  on public.supplier_b2b_incident_events(incident_id, created_at desc);

alter table public.supplier_b2b_incidents enable row level security;
alter table public.supplier_b2b_incident_events enable row level security;
revoke all on public.supplier_b2b_incidents, public.supplier_b2b_incident_events
  from public, anon, authenticated;
grant all on public.supplier_b2b_incidents, public.supplier_b2b_incident_events
  to service_role;

create or replace function public.create_supplier_b2b_incident(
  p_admin_id uuid,
  p_title text,
  p_description text,
  p_severity text,
  p_category text,
  p_related_order_id uuid default null,
  p_related_supplier_id uuid default null,
  p_assigned_admin_id uuid default null,
  p_next_update_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_incident public.supplier_b2b_incidents;
begin
  if p_admin_id is null then
    raise exception 'An authenticated administrator is required.';
  end if;
  if char_length(btrim(coalesce(p_title,''))) not between 5 and 180 then
    raise exception 'Incident title must contain 5 to 180 characters.';
  end if;
  if char_length(btrim(coalesce(p_description,''))) not between 10 and 4000 then
    raise exception 'Incident summary must contain 10 to 4,000 characters.';
  end if;
  if p_severity not in ('p0','p1','p2','p3') then
    raise exception 'Choose a valid incident severity.';
  end if;
  if p_category not in (
    'buyer_support','supplier','fulfilment','payment_verification','dispute',
    'settlement','security','data_integrity','platform','other'
  ) then
    raise exception 'Choose a valid incident category.';
  end if;

  insert into public.supplier_b2b_incidents(
    title,description,severity,category,status,related_order_id,related_supplier_id,
    assigned_admin_id,opened_by,next_update_at
  ) values (
    btrim(p_title),btrim(p_description),p_severity,p_category,'open',
    p_related_order_id,p_related_supplier_id,p_assigned_admin_id,p_admin_id,p_next_update_at
  )
  returning * into v_incident;

  insert into public.supplier_b2b_incident_events(
    incident_id,actor_user_id,event_type,from_status,to_status,note,metadata
  ) values (
    v_incident.id,p_admin_id,'opened',null,'open','Incident created',
    jsonb_build_object('severity',v_incident.severity,'category',v_incident.category)
  );

  return to_jsonb(v_incident);
end;
$$;

create or replace function public.update_supplier_b2b_incident(
  p_admin_id uuid,
  p_incident_id uuid,
  p_changes jsonb,
  p_note text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_incident public.supplier_b2b_incidents;
  v_before jsonb;
  v_after jsonb;
  v_status text;
  v_severity text;
  v_assigned uuid;
  v_next_update timestamptz;
begin
  if p_admin_id is null then
    raise exception 'An authenticated administrator is required.';
  end if;
  if p_incident_id is null then
    raise exception 'A valid incident ID is required.';
  end if;
  if p_changes is null or jsonb_typeof(p_changes) <> 'object' or p_changes = '{}'::jsonb then
    raise exception 'Provide at least one incident field to update.';
  end if;
  if p_changes - array['status','severity','assigned_admin_id','next_update_at'] <> '{}'::jsonb then
    raise exception 'The incident update contains an unsupported field.';
  end if;
  if char_length(btrim(coalesce(p_note,''))) not between 5 and 2000 then
    raise exception 'An update note between 5 and 2,000 characters is required.';
  end if;

  select * into v_incident
    from public.supplier_b2b_incidents
   where id=p_incident_id
   for update;
  if not found then
    raise exception 'B2B incident was not found.';
  end if;

  v_status := coalesce(p_changes->>'status',v_incident.status);
  v_severity := coalesce(p_changes->>'severity',v_incident.severity);
  v_assigned := v_incident.assigned_admin_id;
  v_next_update := v_incident.next_update_at;

  if p_changes ? 'assigned_admin_id' then
    v_assigned := nullif(p_changes->>'assigned_admin_id','')::uuid;
  end if;
  if p_changes ? 'next_update_at' then
    v_next_update := nullif(p_changes->>'next_update_at','')::timestamptz;
  end if;

  if v_status not in ('open','investigating','monitoring','resolved','closed') then
    raise exception 'Choose a valid incident status.';
  end if;
  if v_severity not in ('p0','p1','p2','p3') then
    raise exception 'Choose a valid incident severity.';
  end if;
  if v_incident.status='closed' and v_status<>'closed' then
    raise exception 'A closed incident cannot be reopened; create a linked follow-up incident instead.';
  end if;
  if v_incident.status='resolved' and v_status in ('open','investigating','monitoring') then
    raise exception 'A resolved incident cannot be reopened; create a linked follow-up incident instead.';
  end if;

  v_before := jsonb_build_object(
    'status',v_incident.status,
    'severity',v_incident.severity,
    'assigned_admin_id',v_incident.assigned_admin_id,
    'next_update_at',v_incident.next_update_at
  );

  update public.supplier_b2b_incidents
     set status=v_status,
         severity=v_severity,
         assigned_admin_id=v_assigned,
         next_update_at=v_next_update,
         resolved_at=case
           when v_status='resolved' then coalesce(resolved_at,now())
           when status='resolved' and v_status<>'resolved' then null
           else resolved_at
         end,
         closed_at=case when v_status='closed' then coalesce(closed_at,now()) else closed_at end,
         updated_at=now()
   where id=p_incident_id
   returning * into v_incident;

  v_after := jsonb_build_object(
    'status',v_incident.status,
    'severity',v_incident.severity,
    'assigned_admin_id',v_incident.assigned_admin_id,
    'next_update_at',v_incident.next_update_at
  );

  insert into public.supplier_b2b_incident_events(
    incident_id,actor_user_id,event_type,from_status,to_status,note,metadata
  ) values (
    v_incident.id,p_admin_id,'case_updated',v_before->>'status',
    v_incident.status,btrim(p_note),jsonb_build_object('before',v_before,'after',v_after)
  );

  return to_jsonb(v_incident);
end;
$$;

revoke all on function public.create_supplier_b2b_incident(
  uuid,text,text,text,text,uuid,uuid,uuid,timestamptz
) from public, anon, authenticated;
grant execute on function public.create_supplier_b2b_incident(
  uuid,text,text,text,text,uuid,uuid,uuid,timestamptz
) to service_role;

revoke all on function public.update_supplier_b2b_incident(
  uuid,uuid,jsonb,text
) from public, anon, authenticated;
grant execute on function public.update_supplier_b2b_incident(
  uuid,uuid,jsonb,text
) to service_role;
