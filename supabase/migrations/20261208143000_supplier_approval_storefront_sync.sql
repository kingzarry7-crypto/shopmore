-- Ensure admin approval explicitly reconciles the approved supplier listing
-- with the retail storefront. The sync function itself enforces retail price,
-- stock, verification, and subscription eligibility; no price is inferred.

create or replace function public.admin_review_supplier_product_listing(
  p_listing_id uuid,
  p_admin_id uuid,
  p_decision text,
  p_reason text default ''
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_listing public.supplier_product_listings%rowtype;
  v_supplier public.seller_accounts%rowtype;
  v_new_status text;
  v_event_type text;
  v_reason text := left(trim(coalesce(p_reason,'')),500);
begin
  if p_admin_id is null or not exists (
    select 1 from public.profiles where id=p_admin_id and role='admin'
  ) then raise exception 'Admin access required'; end if;
  if p_decision not in ('start_review','approve','reject','needs_information','suspend') then
    raise exception 'Invalid supplier product decision';
  end if;
  if p_decision in ('reject','needs_information','suspend') and length(v_reason)<5 then
    raise exception 'A reason of at least 5 characters is required';
  end if;

  select * into v_listing from public.supplier_product_listings where id=p_listing_id for update;
  if not found then raise exception 'Supplier product listing not found'; end if;
  select * into v_supplier from public.seller_accounts where user_id=v_listing.supplier_id;
  if not found then raise exception 'Supplier account not found'; end if;

  if p_decision='start_review' then
    if v_listing.status not in ('pending','under_review') then
      raise exception 'This product listing is not awaiting review';
    end if;
    v_new_status := 'under_review';
    v_event_type := 'review_started';
  elsif p_decision='approve' then
    if v_listing.status<>'under_review' then
      raise exception 'Start review before approving this product listing';
    end if;
    if v_supplier.verification_status<>'verified'
       or v_supplier.seller_status<>'active'
       or v_supplier.subscription_status<>'active'
       or v_supplier.current_period_end is null
       or v_supplier.current_period_end<=now() then
      raise exception 'Supplier must remain verified with an active subscription before listing approval';
    end if;
    v_new_status := 'approved';
    v_event_type := 'approved';
  elsif p_decision='reject' then
    if v_listing.status not in ('pending','under_review') then
      raise exception 'This product listing cannot be rejected in its current state';
    end if;
    v_new_status := 'rejected';
    v_event_type := 'rejected';
  elsif p_decision='needs_information' then
    if v_listing.status not in ('pending','under_review') then
      raise exception 'This product listing cannot request information in its current state';
    end if;
    v_new_status := 'needs_information';
    v_event_type := 'needs_information';
  else
    if v_listing.status<>'approved' then raise exception 'Only approved listings can be suspended'; end if;
    v_new_status := 'suspended';
    v_event_type := 'suspended';
  end if;

  update public.supplier_product_listings
     set status=v_new_status,
         review_note=case when p_decision='approve' then '' else v_reason end,
         reviewed_at=now(),
         reviewed_by=p_admin_id,
         updated_at=now()
   where id=p_listing_id;

  -- Explicitly reconcile the retail product after every moderation decision.
  -- The sync function only activates listings with a real retail price,
  -- positive stock, and an eligible supplier; all other cases remain hidden.
  perform public.sync_supplier_listing_to_storefront(p_listing_id);

  insert into public.supplier_product_listing_events(
    listing_id,supplier_id,actor_user_id,event_type,previous_status,new_status,reason
  ) values (
    p_listing_id,v_listing.supplier_id,p_admin_id,v_event_type,v_listing.status,v_new_status,v_reason
  );

  return jsonb_build_object(
    'listing_id',p_listing_id,'status',v_new_status,'supplier_id',v_listing.supplier_id,
    'event_type',v_event_type
  );
end;
$$;

revoke all on function public.admin_review_supplier_product_listing(uuid,uuid,text,text)
  from public,anon,authenticated;
grant execute on function public.admin_review_supplier_product_listing(uuid,uuid,text,text)
  to service_role;
