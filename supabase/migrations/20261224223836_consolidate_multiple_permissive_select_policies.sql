-- Remove overlapping SELECT policies while preserving public and authenticated access.
drop policy if exists homepage_hero_admin_all on public.homepage_hero_banners;
drop policy if exists homepage_hero_public_read on public.homepage_hero_banners;

create policy homepage_hero_public_read
  on public.homepage_hero_banners
  for select to anon
  using (
    active = true
    and (starts_at is null or starts_at <= now())
    and (ends_at is null or ends_at > now())
  );

create policy homepage_hero_authenticated_read
  on public.homepage_hero_banners
  for select to authenticated
  using (
    (
      active = true
      and (starts_at is null or starts_at <= now())
      and (ends_at is null or ends_at > now())
    )
    or private.is_admin()
  );

create policy homepage_hero_admin_insert
  on public.homepage_hero_banners
  for insert to authenticated
  with check (private.is_admin());

create policy homepage_hero_admin_update
  on public.homepage_hero_banners
  for update to authenticated
  using (private.is_admin())
  with check (private.is_admin());

create policy homepage_hero_admin_delete
  on public.homepage_hero_banners
  for delete to authenticated
  using (private.is_admin());

-- Customer, admin, and seller visibility is now expressed by one SELECT policy.
drop policy if exists order_items_self_read on public.order_items;
drop policy if exists order_items_seller_self_read on public.order_items;
create policy order_items_customer_seller_admin_read
  on public.order_items
  for select to authenticated
  using (
    seller_id = (select auth.uid())
    or exists (
      select 1
      from public.orders o
      where o.id = order_items.order_id
        and (
          o.user_id = (select auth.uid())
          or private.is_admin()
        )
    )
  );

-- Anonymous public reads stay separate from authenticated self-service reads.
drop policy if exists seller_accounts_public_active on public.seller_accounts;
drop policy if exists seller_accounts_self_read on public.seller_accounts;
create policy seller_accounts_public_active
  on public.seller_accounts
  for select to anon
  using (
    seller_status = 'active'
    and subscription_status = 'active'
    and current_period_end > now()
  );
create policy seller_accounts_authenticated_read
  on public.seller_accounts
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or (
      seller_status = 'active'
      and subscription_status = 'active'
      and current_period_end > now()
    )
  );
