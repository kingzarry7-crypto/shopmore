-- Supplier onboarding and subscription plan catalogue.
-- Selecting a plan records intent only; no charge, payment link, or activation occurs here.

create table if not exists public.supplier_subscription_plans (
  id text primary key,
  name text not null,
  description text not null default '',
  monthly_fee numeric(12,2),
  commission_rate numeric(5,4),
  billing_interval text not null default 'monthly' check (billing_interval in ('monthly','custom')),
  requires_sales_contact boolean not null default false,
  features jsonb not null default '[]'::jsonb,
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (monthly_fee is null or monthly_fee >= 0),
  check (commission_rate is null or commission_rate between 0 and 0.25),
  check ((requires_sales_contact and monthly_fee is null) or (not requires_sales_contact and monthly_fee is not null))
);

insert into public.supplier_subscription_plans
  (id,name,description,monthly_fee,commission_rate,billing_interval,requires_sales_contact,features,sort_order,active)
values
  ('starter','Starter','For small businesses beginning to sell online',10000,0.05,'monthly',false,
    '["Verified supplier profile","Product listings (after approval)","Order management","Basic sales reporting"]'::jsonb,10,true),
  ('professional','Professional','For growing retailers and established suppliers',25000,0.035,'monthly',false,
    '["Everything in Starter","Advanced business reports","Multiple staff accounts (when enabled)","Priority support"]'::jsonb,20,true),
  ('enterprise','Enterprise','Custom arrangements for distributors and large suppliers',null,null,'custom',true,
    '["Custom commercial terms","Large catalogue support","Multiple locations (when enabled)","Dedicated onboarding"]'::jsonb,30,true)
on conflict (id) do update set
  name=excluded.name,
  description=excluded.description,
  monthly_fee=excluded.monthly_fee,
  commission_rate=excluded.commission_rate,
  billing_interval=excluded.billing_interval,
  requires_sales_contact=excluded.requires_sales_contact,
  features=excluded.features,
  sort_order=excluded.sort_order,
  active=excluded.active,
  updated_at=now();

alter table public.seller_accounts
  add column if not exists business_registration_type text not null default 'registered',
  add column if not exists business_category text not null default '',
  add column if not exists business_description text not null default '',
  add column if not exists application_terms_accepted_at timestamptz,
  add column if not exists selected_plan_id text references public.supplier_subscription_plans(id) on delete restrict,
  add column if not exists plan_selected_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname='seller_accounts_registration_type_check'
      and conrelid='public.seller_accounts'::regclass
  ) then
    alter table public.seller_accounts
      add constraint seller_accounts_registration_type_check
      check (business_registration_type in ('registered','individual','cooperative'));
  end if;
end $$;

create table if not exists public.supplier_plan_selection_events (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.seller_accounts(user_id) on delete cascade,
  previous_plan_id text references public.supplier_subscription_plans(id) on delete set null,
  new_plan_id text not null references public.supplier_subscription_plans(id) on delete restrict,
  created_at timestamptz not null default now()
);
create index if not exists supplier_plan_selection_events_seller_idx
  on public.supplier_plan_selection_events(seller_id,created_at desc);
alter table public.supplier_plan_selection_events enable row level security;
revoke all on public.supplier_plan_selection_events from public, anon, authenticated;
grant all on public.supplier_plan_selection_events to service_role;

alter table public.supplier_subscription_plans enable row level security;
revoke all on public.supplier_subscription_plans from public, anon, authenticated;
grant select (id,name,description,monthly_fee,commission_rate,billing_interval,requires_sales_contact,features,sort_order,active)
  on public.supplier_subscription_plans to anon, authenticated;
drop policy if exists supplier_plans_public_read on public.supplier_subscription_plans;
create policy supplier_plans_public_read on public.supplier_subscription_plans
  for select to anon,authenticated using (active=true);
grant all on public.supplier_subscription_plans to service_role;

create or replace function public.submit_supplier_application(
  p_user_id uuid,
  p_business_name text,
  p_contact_phone text,
  p_business_registration_type text,
  p_cac_registration_number text,
  p_business_address text,
  p_business_category text,
  p_business_description text,
  p_plan_id text,
  p_terms_accepted boolean
) returns jsonb
language plpgsql
security definer
set search_path=public,pg_temp
as $$
declare
  v_existing public.seller_accounts%rowtype;
  v_plan public.supplier_subscription_plans%rowtype;
  v_name text := trim(coalesce(p_business_name,''));
  v_phone text := trim(coalesce(p_contact_phone,''));
  v_reg_type text := trim(coalesce(p_business_registration_type,''));
  v_cac text := trim(coalesce(p_cac_registration_number,''));
  v_address text := trim(coalesce(p_business_address,''));
  v_category text := trim(coalesce(p_business_category,''));
  v_description text := trim(coalesce(p_business_description,''));
begin
  if p_user_id is null or not exists(select 1 from public.profiles where id=p_user_id) then
    raise exception 'A valid signed-in ShopMore account is required';
  end if;
  if length(v_name)<2 or length(v_name)>160 then raise exception 'Business name must be 2 to 160 characters'; end if;
  if length(v_phone)<7 or length(v_phone)>40 then raise exception 'Enter a valid business phone number'; end if;
  if v_reg_type not in ('registered','individual','cooperative') then raise exception 'Choose a valid business registration type'; end if;
  if v_reg_type='registered' and length(v_cac)<3 then raise exception 'Enter the CAC registration number for your registered business'; end if;
  if length(v_cac)>80 then raise exception 'CAC registration number is too long'; end if;
  if length(v_address)<8 or length(v_address)>500 then raise exception 'Business address must be 8 to 500 characters'; end if;
  if length(v_category)<2 or length(v_category)>80 then raise exception 'Choose a business category'; end if;
  if length(v_description)>1000 then raise exception 'Business description must be 1,000 characters or fewer'; end if;
  if not coalesce(p_terms_accepted,false) then raise exception 'Please accept the supplier application terms'; end if;

  select * into v_plan from public.supplier_subscription_plans where id=p_plan_id and active=true;
  if not found then raise exception 'Choose an available supplier plan'; end if;

  select * into v_existing from public.seller_accounts where user_id=p_user_id for update;
  if found then
    if v_existing.verification_status not in ('not_submitted','rejected','needs_information') then
      return jsonb_build_object(
        'submitted',false,
        'already_submitted',true,
        'verification_status',v_existing.verification_status,
        'seller_status',v_existing.seller_status,
        'subscription_status',v_existing.subscription_status,
        'selected_plan_id',v_existing.selected_plan_id
      );
    end if;
    update public.seller_accounts set
      business_name=v_name,
      contact_phone=v_phone,
      business_registration_type=v_reg_type,
      cac_registration_number=case when v_reg_type='registered' then v_cac else null end,
      business_address=v_address,
      business_category=v_category,
      business_description=v_description,
      application_terms_accepted_at=now(),
      selected_plan_id=p_plan_id,
      plan_selected_at=now(),
      verification_status='pending',
      seller_status='pending',
      verification_submitted_at=now(),
      verification_reviewed_at=null,
      verification_reviewed_by=null,
      verification_rejection_reason=null,
      updated_at=now()
    where user_id=p_user_id;
  else
    insert into public.seller_accounts(
      user_id,business_name,contact_phone,business_registration_type,cac_registration_number,
      business_address,business_category,business_description,application_terms_accepted_at,
      selected_plan_id,plan_selected_at,seller_status,subscription_status,
      verification_status,verification_submitted_at
    ) values (
      p_user_id,v_name,v_phone,v_reg_type,case when v_reg_type='registered' then v_cac else null end,
      v_address,v_category,v_description,now(),
      p_plan_id,now(),'pending','inactive','pending',now()
    );
  end if;

  insert into public.seller_verification_events(
    seller_id,actor_user_id,event_type,previous_status,new_status,reason
  ) values (
    p_user_id,p_user_id,'application_submitted',
    coalesce(v_existing.verification_status,'not_submitted'),'pending','Supplier application submitted'
  );

  return jsonb_build_object(
    'submitted',true,
    'already_submitted',false,
    'verification_status','pending',
    'seller_status','pending',
    'subscription_status','inactive',
    'selected_plan_id',p_plan_id,
    'payment_required_now',false
  );
end;
$$;

create or replace function public.select_supplier_subscription_plan(
  p_user_id uuid,
  p_plan_id text
) returns jsonb
language plpgsql
security definer
set search_path=public,pg_temp
as $$
declare
  v_seller public.seller_accounts%rowtype;
  v_plan public.supplier_subscription_plans%rowtype;
begin
  if p_user_id is null then raise exception 'Login required'; end if;
  select * into v_plan from public.supplier_subscription_plans where id=p_plan_id and active=true;
  if not found then raise exception 'Choose an available supplier plan'; end if;
  select * into v_seller from public.seller_accounts where user_id=p_user_id for update;
  if not found then raise exception 'Submit a supplier application before selecting a plan'; end if;
  if v_seller.subscription_status='active'
     and v_seller.current_period_end is not null
     and v_seller.current_period_end>now() then
    raise exception 'Contact ShopMore support to change an active supplier subscription';
  end if;

  update public.seller_accounts
  set selected_plan_id=p_plan_id,plan_selected_at=now(),updated_at=now()
  where user_id=p_user_id;

  if v_seller.selected_plan_id is distinct from p_plan_id then
    insert into public.supplier_plan_selection_events(seller_id,previous_plan_id,new_plan_id)
    values(p_user_id,v_seller.selected_plan_id,p_plan_id);
  end if;

  return jsonb_build_object(
    'selected_plan_id',p_plan_id,
    'subscription_status',v_seller.subscription_status,
    'verification_status',v_seller.verification_status,
    'payment_enabled',false
  );
end;
$$;

revoke all on function public.submit_supplier_application(uuid,text,text,text,text,text,text,text,text,boolean) from public,anon,authenticated;
revoke all on function public.select_supplier_subscription_plan(uuid,text) from public,anon,authenticated;
grant execute on function public.submit_supplier_application(uuid,text,text,text,text,text,text,text,text,boolean) to service_role;
grant execute on function public.select_supplier_subscription_plan(uuid,text) to service_role;
