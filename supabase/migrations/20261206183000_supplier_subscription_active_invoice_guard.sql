-- Prevent duplicate supplier charges while a verified subscription is already current.
create or replace function public.guard_supplier_plan_invoice_no_active_subscription()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_subscription_status text;
  v_period_end timestamptz;
begin
  select subscription_status,current_period_end
    into v_subscription_status,v_period_end
    from public.seller_accounts
   where user_id = new.seller_id
   for update;

  if v_subscription_status = 'active' and v_period_end is not null and v_period_end > now() then
    raise exception 'Your supplier subscription is already active until %',v_period_end;
  end if;
  return new;
end;
$$;

drop trigger if exists supplier_plan_invoice_no_duplicate_active on public.supplier_plan_invoices;
create trigger supplier_plan_invoice_no_duplicate_active
before insert on public.supplier_plan_invoices
for each row execute function public.guard_supplier_plan_invoice_no_active_subscription();

revoke all on function public.guard_supplier_plan_invoice_no_active_subscription() from public,anon,authenticated;
grant execute on function public.guard_supplier_plan_invoice_no_active_subscription() to service_role;
