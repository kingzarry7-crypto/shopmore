-- End-to-end transactional tests for ShopMore VIP, points and Points Mall.
\set ON_ERROR_STOP on
do $$
declare
  v_user uuid := gen_random_uuid();
  v_product text := 'loyalty-test-product';
  v_address uuid;
  v_review uuid;
  v_order uuid;
  v_redemption jsonb;
  v_repeated jsonb;
  v_account public.shopmore_loyalty_accounts%rowtype;
  v_stock integer;
  v_lifetime bigint;
  v_request uuid := gen_random_uuid();
begin
  insert into auth.users(id) values (v_user);
  insert into public.profiles(id) values (v_user);
  select * into v_account from public.shopmore_loyalty_accounts where user_id = v_user;
  if v_account.available_points <> 100 or v_account.lifetime_points <> 100 then
    raise exception 'Registration must award exactly 100 points';
  end if;

  if not public.shopmore_daily_checkin(v_user) then
    raise exception 'First daily check-in must award points';
  end if;
  if public.shopmore_daily_checkin(v_user) then
    raise exception 'Second daily check-in must be idempotent';
  end if;

  insert into public.products(id,slug,title,price,stock)
  values (v_product,'loyalty-test-product','Loyalty Test Reward',350.10,2);
  insert into public.customer_addresses(user_id,recipient_name,phone,address,city,state)
  values (v_user,'Test Customer','08000000000','1 Test Street','Lagos','Lagos')
  returning id into v_address;

  insert into public.product_reviews(user_id,product_id,status,photos)
  values (v_user,v_product,'pending',ARRAY['https://example.invalid/review.jpg'])
  returning id into v_review;
  select * into v_account from public.shopmore_loyalty_accounts where user_id=v_user;
  if v_account.available_points <> 110 then
    raise exception 'A pending review must not earn points';
  end if;
  update public.product_reviews set status='approved' where id=v_review;
  select * into v_account from public.shopmore_loyalty_accounts where user_id=v_user;
  if v_account.available_points <> 510 then
    raise exception 'Approved review with a photo must award 400 points (got %)',v_account.available_points;
  end if;

  insert into public.orders(user_id,status,payment_status,subtotal,total)
  values (v_user,'pending','paid',0,0) returning id into v_order;
  update public.orders set status='delivered' where id=v_order;
  select * into v_account from public.shopmore_loyalty_accounts where user_id=v_user;
  if v_account.available_points <> 510 then
    raise exception 'A zero-value order must not earn points';
  end if;

  insert into public.orders(user_id,status,payment_status,subtotal,total)
  values (v_user,'pending','failed',10000,10000) returning id into v_order;
  update public.orders set status='delivered' where id=v_order;
  select * into v_account from public.shopmore_loyalty_accounts where user_id=v_user;
  if v_account.available_points <> 510 then
    raise exception 'An unpaid delivered order must not earn points';
  end if;

  insert into public.orders(user_id,status,payment_status,subtotal,total)
  values (v_user,'pending','paid',10000,10000) returning id into v_order;
  update public.orders set status='paid' where id=v_order;
  update public.orders set status='delivered' where id=v_order;
  -- Repeated updates after delivery must never award the same order twice.
  update public.orders set payment_status='paid' where id=v_order;
  select * into v_account from public.shopmore_loyalty_accounts where user_id=v_user;
  if v_account.available_points <> 910 then
    raise exception 'Delivered paid order must award 4%% of subtotal (got %)',v_account.available_points;
  end if;

  insert into public.orders(user_id,status,payment_status,subtotal,total)
  values (v_user,'pending','paid',230000,230000) returning id into v_order;
  update public.orders set status='paid' where id=v_order;
  update public.orders set status='delivered' where id=v_order;
  select * into v_account from public.shopmore_loyalty_accounts where user_id=v_user;
  if v_account.lifetime_points <> 10110 or v_account.vip_unlocked_at is null then
    raise exception 'VIP must unlock at 10000 lifetime points (lifetime %, vip %)',v_account.lifetime_points,v_account.vip_unlocked_at;
  end if;

  insert into public.orders(user_id,status,payment_status,subtotal,total)
  values (v_user,'pending','paid',10000,10000) returning id into v_order;
  update public.orders set status='paid' where id=v_order;
  update public.orders set status='delivered' where id=v_order;
  select * into v_account from public.shopmore_loyalty_accounts where user_id=v_user;
  if v_account.available_points <> 10710 or v_account.lifetime_points <> 10710 then
    raise exception 'VIP purchase must earn 1.5x points (available %, lifetime %)',v_account.available_points,v_account.lifetime_points;
  end if;

  v_redemption := public.redeem_shopmore_points_product(v_user,v_product,v_address,v_request);
  if (v_redemption->>'points_cost')::bigint <> 351 then
    raise exception 'Points Mall cost should round up to the nearest whole point';
  end if;
  v_repeated := public.redeem_shopmore_points_product(v_user,v_product,v_address,v_request);
  if v_redemption->>'id' is distinct from v_repeated->>'id' then
    raise exception 'Retrying the same redemption request must return the same redemption';
  end if;
  select * into v_account from public.shopmore_loyalty_accounts where user_id=v_user;
  select stock into v_stock from public.products where id=v_product;
  if v_account.available_points <> 10359 or v_account.lifetime_points <> 10710 or v_stock <> 1 then
    raise exception 'Redemption must debit points once and reserve one unit of stock';
  end if;

  v_redemption := public.update_shopmore_redemption_status((v_redemption->>'id')::uuid,'cancelled',null);
  v_redemption := public.update_shopmore_redemption_status((v_redemption->>'id')::uuid,'cancelled',null);
  select * into v_account from public.shopmore_loyalty_accounts where user_id=v_user;
  select stock into v_stock from public.products where id=v_product;
  if v_account.available_points <> 10710 or v_account.lifetime_points <> 10710 or v_stock <> 2 then
    raise exception 'Cancellation must refund the points and return stock exactly once';
  end if;

  v_request := gen_random_uuid();
  v_redemption := public.redeem_shopmore_points_product(v_user,v_product,v_address,v_request);
  v_redemption := public.update_shopmore_redemption_status((v_redemption->>'id')::uuid,'processing',null);
  v_redemption := public.update_shopmore_redemption_status((v_redemption->>'id')::uuid,'shipped','SM-LOYALTY-001');
  v_redemption := public.update_shopmore_redemption_status((v_redemption->>'id')::uuid,'delivered',null);
  if v_redemption->>'status' <> 'delivered' or v_redemption->>'tracking_code' <> 'SM-LOYALTY-001' then
    raise exception 'Redemption delivery status and tracking code must persist';
  end if;

  begin
    perform public.update_shopmore_redemption_status((v_redemption->>'id')::uuid,'cancelled',null);
    raise exception 'Delivered rewards must not be cancellable';
  exception when others then
    if sqlerrm = 'Delivered rewards must not be cancellable' then raise; end if;
  end;

  select * into v_account from public.shopmore_loyalty_accounts where user_id=v_user;
  if v_account.lifetime_points <> 10710 then
    raise exception 'Redeemed points must not reduce lifetime VIP progress';
  end if;

  -- Existing ShopMore account deletion cascades auth.users -> profiles. Reward
  -- delivery history must remain auditable while all saved address PII is removed.
  delete from auth.users where id = v_user;
  if exists (select 1 from public.shopmore_loyalty_accounts where user_id = v_user) then
    raise exception 'Deleted customers must not retain a points wallet';
  end if;
  if exists (select 1 from public.shopmore_loyalty_ledger where user_id = v_user) then
    raise exception 'Deleted customers must not retain identifiable points history';
  end if;
  if (select count(*) from public.shopmore_loyalty_redemptions
      where user_id is null
        and delivery_address->>'address' = '[deleted]'
        and delivery_address->>'phone' = '') <> 2 then
    raise exception 'Reward history must be retained with personal delivery details anonymised';
  end if;
end;
$$;
