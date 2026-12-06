-- Bind incident ownership to ShopMore's protected administrator allowlist.
-- Revoked administrators are unassigned automatically with an auditable event.

create or replace function public.clear_supplier_b2b_incident_assignment_before_admin_removal()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_incident record;
begin
  for v_incident in
    select id, status, assigned_admin_id
      from public.supplier_b2b_incidents
     where assigned_admin_id = old.user_id
     for update
  loop
    update public.supplier_b2b_incidents
       set assigned_admin_id = null,
           updated_at = now()
     where id = v_incident.id;

    insert into public.supplier_b2b_incident_events (
      incident_id, actor_user_id, event_type, from_status, to_status, note, metadata
    ) values (
      v_incident.id,
      null,
      'case_updated',
      v_incident.status,
      v_incident.status,
      'Assignment cleared because administrator access was removed from the ShopMore allowlist.',
      jsonb_build_object(
        'before', jsonb_build_object('assigned_admin_id', v_incident.assigned_admin_id),
        'after', jsonb_build_object('assigned_admin_id', null),
        'reason', 'admin_allowlist_removed'
      )
    );
  end loop;
  return old;
end;
$$;

revoke all on function public.clear_supplier_b2b_incident_assignment_before_admin_removal()
  from public, anon, authenticated;
grant execute on function public.clear_supplier_b2b_incident_assignment_before_admin_removal()
  to service_role;

drop trigger if exists supplier_b2b_incidents_clear_admin_assignment
  on public.admin_allowlist;
create trigger supplier_b2b_incidents_clear_admin_assignment
before delete on public.admin_allowlist
for each row
execute function public.clear_supplier_b2b_incident_assignment_before_admin_removal();

-- Clean up any historical assignment that does not meet the current allowlist.
do $$
declare
  v_incident record;
begin
  for v_incident in
    select id, status, assigned_admin_id
      from public.supplier_b2b_incidents
     where assigned_admin_id is not null
       and not exists (
         select 1
           from public.admin_allowlist allowlist
          where allowlist.user_id = supplier_b2b_incidents.assigned_admin_id
       )
     for update
  loop
    update public.supplier_b2b_incidents
       set assigned_admin_id = null,
           updated_at = now()
     where id = v_incident.id;

    insert into public.supplier_b2b_incident_events (
      incident_id, actor_user_id, event_type, from_status, to_status, note, metadata
    ) values (
      v_incident.id,
      null,
      'case_updated',
      v_incident.status,
      v_incident.status,
      'Assignment cleared because the existing assignee was not on the ShopMore administrator allowlist.',
      jsonb_build_object(
        'before', jsonb_build_object('assigned_admin_id', v_incident.assigned_admin_id),
        'after', jsonb_build_object('assigned_admin_id', null),
        'reason', 'legacy_assignee_not_allowlisted'
      )
    );
  end loop;
end;
$$;

do $$
begin
  if not exists (
    select 1
      from pg_constraint
     where conname = 'supplier_b2b_incidents_assigned_admin_allowlist_fkey'
       and conrelid = 'public.supplier_b2b_incidents'::regclass
  ) then
    alter table public.supplier_b2b_incidents
      add constraint supplier_b2b_incidents_assigned_admin_allowlist_fkey
      foreign key (assigned_admin_id)
      references public.admin_allowlist(user_id)
      on delete set null;
  end if;
end;
$$;
