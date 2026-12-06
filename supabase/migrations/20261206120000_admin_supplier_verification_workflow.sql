-- ShopMore admin-only supplier verification review workflow.
-- All transitions are serialized per supplier and recorded in a private audit trail.

create or replace function public.admin_review_supplier_verification(
  p_seller_id uuid,
  p_admin_id uuid,
  p_decision text,
  p_reason text default ''
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_seller public.seller_accounts%rowtype;
  v_new_verification_status text;
  v_new_seller_status text;
  v_event_type text;
  v_reason text := left(trim(coalesce(p_reason, '')), 500);
begin
  if p_admin_id is null or not exists (
    select 1 from public.profiles p
    where p.id = p_admin_id and p.role = 'admin'
  ) then
    raise exception 'Admin access required';
  end if;

  if p_decision not in ('start_review', 'approve', 'reject', 'needs_information', 'suspend') then
    raise exception 'Invalid supplier verification decision';
  end if;

  if p_decision in ('reject', 'needs_information', 'suspend') and length(v_reason) < 5 then
    raise exception 'A reason of at least 5 characters is required';
  end if;

  select * into v_seller
  from public.seller_accounts
  where user_id = p_seller_id
  for update;

  if not found then
    raise exception 'Supplier application not found';
  end if;

  if p_decision = 'start_review' then
    if v_seller.verification_status not in ('pending', 'needs_information', 'under_review') then
      raise exception 'This supplier application is not awaiting review';
    end if;
    v_new_verification_status := 'under_review';
    v_new_seller_status := v_seller.seller_status;
    v_event_type := 'review_started';
  elsif p_decision = 'approve' then
    if v_seller.verification_status not in ('pending', 'under_review', 'needs_information') then
      raise exception 'This supplier application cannot be approved in its current state';
    end if;
    v_new_verification_status := 'verified';
    v_new_seller_status := case
      when v_seller.subscription_status = 'active'
       and v_seller.current_period_end is not null
       and v_seller.current_period_end > now()
      then 'active'
      else 'pending'
    end;
    v_event_type := 'approved';
  elsif p_decision = 'reject' then
    if v_seller.verification_status = 'verified' then
      raise exception 'Use suspension or request re-verification for an already verified supplier';
    end if;
    v_new_verification_status := 'rejected';
    v_new_seller_status := 'suspended';
    v_event_type := 'rejected';
  elsif p_decision = 'needs_information' then
    if v_seller.verification_status = 'rejected' then
      raise exception 'A rejected supplier cannot be sent an information request';
    end if;
    v_new_verification_status := 'needs_information';
    v_new_seller_status := 'suspended';
    v_event_type := 'more_information_requested';
  else
    v_new_verification_status := v_seller.verification_status;
    v_new_seller_status := 'suspended';
    v_event_type := 'suspended';
  end if;

  update public.seller_accounts
  set verification_status = v_new_verification_status,
      seller_status = v_new_seller_status,
      verification_reviewed_at = case
        when p_decision in ('approve', 'reject', 'needs_information') then now()
        else verification_reviewed_at
      end,
      verification_reviewed_by = p_admin_id,
      verification_rejection_reason = case
        when p_decision in ('reject', 'needs_information', 'suspend') then v_reason
        when p_decision = 'approve' then null
        else verification_rejection_reason
      end,
      updated_at = now()
  where user_id = p_seller_id;

  insert into public.seller_verification_events(
    seller_id, actor_user_id, event_type, previous_status, new_status, reason
  ) values (
    p_seller_id, p_admin_id, v_event_type,
    v_seller.verification_status, v_new_verification_status, v_reason
  );

  return jsonb_build_object(
    'seller_id', p_seller_id,
    'verification_status', v_new_verification_status,
    'seller_status', v_new_seller_status,
    'subscription_status', v_seller.subscription_status,
    'period_end', v_seller.current_period_end,
    'event_type', v_event_type
  );
end;
$$;

revoke all on function public.admin_review_supplier_verification(uuid,uuid,text,text) from public, anon, authenticated;
grant execute on function public.admin_review_supplier_verification(uuid,uuid,text,text) to service_role;
