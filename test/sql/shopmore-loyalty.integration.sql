insert into public.profiles(id,full_name,email) values('11111111-1111-4111-8111-111111111111','Loyalty Customer','loyalty@example.test');
do $$
declare
 v_result jsonb;v_balance integer;v_order_one uuid;v_order_two uuid;v_order_three uuid;v_redemption uuid;
 v_admin uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';v_address uuid:='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
 v_stock integer;v_total numeric(12,2);v_vip_discount numeric(12,2);
begin
 if not exists(select 1 from public.shopmore_points_ledger where user_id='ffffffff-ffff-4fff-8fff-ffffffffffff' and source_key='signup:welcome' and points_delta=100) then
   raise exception 'Existing customers should receive the one-time 100-point backfill';
 end if;
 if exists(select 1 from public.shopmore_points_ledger where user_id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee' and source_key='signup:welcome') then
   raise exception 'Existing admin accounts must not receive customer welcome points';
 end if;
 if exists(select 1 from public.shopmore_points_ledger where user_id='dddddddd-dddd-4ddd-8ddd-dddddddddddd' and source_key='signup:welcome') then
   raise exception 'Existing seller accounts must not receive customer welcome points';
 end if;
 select coalesce(sum(points_delta),0)::integer into v_balance from public.shopmore_points_ledger where user_id='11111111-1111-4111-8111-111111111111';
 if v_balance<>100 then raise exception 'Signup points expected 100, got %',v_balance;end if;
 v_result:=public.shopmore_daily_checkin('11111111-1111-4111-8111-111111111111');
 if (v_result->>'awardedPoints')::integer<>110 then raise exception 'First check-in should award 110 points: %',v_result;end if;
 v_result:=public.shopmore_daily_checkin('11111111-1111-4111-8111-111111111111');
 if (v_result->>'alreadyCheckedIn')::boolean is not true or (v_result->>'awardedPoints')::integer<>0 then raise exception 'Same-day check-in must be idempotent: %',v_result;end if;
 insert into public.products(id,title,category,price,stock,image_url) values('reward-test-product','Reward Test Product','Electronics',250,2,'https://example.test/reward.jpg');
 insert into public.product_reviews(product_id,user_id,status,verified_purchase,photos) values('reward-test-product','11111111-1111-4111-8111-111111111111','approved',true,array['https://example.test/review.jpg']);
 update public.product_reviews set status='approved' where product_id='reward-test-product';
 select coalesce(sum(points_delta),0)::integer into v_balance from public.shopmore_points_ledger where user_id='11111111-1111-4111-8111-111111111111';
 if v_balance<>610 then raise exception 'Verified review with photo should award 400 points, balance=%',v_balance;end if;
 insert into public.orders(user_id,status,payment_status,subtotal,shipping,total) values('11111111-1111-4111-8111-111111111111','pending','pending',400000,0,400000) returning id into v_order_one;
 update public.orders set payment_status='paid',status='paid' where id=v_order_one;
 insert into public.orders(user_id,status,payment_status,subtotal,shipping,total) values('11111111-1111-4111-8111-111111111111','pending','pending',50000,0,50000) returning id into v_order_two;
 update public.orders set payment_status='paid',status='paid' where id=v_order_two;
 if not exists(select 1 from public.shopmore_vip_memberships where user_id='11111111-1111-4111-8111-111111111111') then raise exception 'Customer should unlock VIP after 5,000 lifetime points';end if;
 insert into public.orders(user_id,status,payment_status,subtotal,shipping,total) values('11111111-1111-4111-8111-111111111111','pending','pending',10000,0,10000) returning id into v_order_three;
 select total,vip_discount_amount into v_total,v_vip_discount from public.orders where id=v_order_three;
 if v_vip_discount<>200 or v_total<>9800 then raise exception 'VIP discount should be 2%%: discount %, total %',v_vip_discount,v_total;end if;
 update public.orders set total=20000 where id=v_order_three;
 select total into v_total from public.orders where id=v_order_three;
 if v_total<>19800 then raise exception 'VIP discount should survive total recalculation: %',v_total;end if;
 update public.orders set payment_status='paid',status='paid' where id=v_order_three;
 update public.orders set payment_status='refunded',status='refunded' where id=v_order_two;
 if not exists(select 1 from public.shopmore_vip_memberships where user_id='11111111-1111-4111-8111-111111111111') then raise exception 'VIP membership must persist after refund';end if;
 insert into public.profiles(id,role,full_name) values(v_admin,'admin','ShopMore Admin');
 if exists(select 1 from public.shopmore_points_ledger where user_id=v_admin and source_key='signup:welcome') then
   raise exception 'New admin profiles must not receive customer welcome points';
 end if;
 insert into public.profiles(id,role,full_name) values('cccccccc-cccc-4ccc-8ccc-cccccccccccc','seller','ShopMore Seller');
 if exists(select 1 from public.shopmore_points_ledger where user_id='cccccccc-cccc-4ccc-8ccc-cccccccccccc' and source_key='signup:welcome') then
   raise exception 'New seller profiles must not receive customer welcome points';
 end if;
 insert into public.customer_addresses(id,user_id,recipient_name,phone,address,city,state,is_default) values(v_address,'11111111-1111-4111-8111-111111111111','Loyalty Customer','08000000000','1 Test Street','Lagos','Lagos',true);
 v_result:=public.shopmore_redeem_product('11111111-1111-4111-8111-111111111111','reward-test-product',v_address);v_redemption:=(v_result->>'id')::uuid;
 select stock into v_stock from public.products where id='reward-test-product';
 if v_stock<>1 then raise exception 'Redemption must reserve one product, stock=%',v_stock;end if;
 select coalesce(sum(points_delta),0)::integer into v_balance from public.shopmore_points_ledger where user_id='11111111-1111-4111-8111-111111111111';
 if v_balance<>16960 then raise exception '250-point redemption should reduce balance to 16960, got %',v_balance;end if;
 v_result:=public.shopmore_update_point_redemption(v_redemption,v_admin,'cancelled','');
 v_result:=public.shopmore_update_point_redemption(v_redemption,v_admin,'cancelled','');
 select stock into v_stock from public.products where id='reward-test-product';
 select coalesce(sum(points_delta),0)::integer into v_balance from public.shopmore_points_ledger where user_id='11111111-1111-4111-8111-111111111111';
 if v_stock<>2 or v_balance<>17210 then raise exception 'Cancellation must restore points and stock once (stock %, balance %)',v_stock,v_balance;end if;
 if (select count(*) from public.shopmore_points_ledger where user_id='11111111-1111-4111-8111-111111111111' and source_key='redemption-refund:'||v_redemption::text)<>1 then raise exception 'Cancellation refund ledger entry must be unique';end if;
 v_result:=public.shopmore_redeem_product('11111111-1111-4111-8111-111111111111','reward-test-product',v_address);v_redemption:=(v_result->>'id')::uuid;
 perform public.shopmore_update_point_redemption(v_redemption,v_admin,'processing','');
 perform public.shopmore_update_point_redemption(v_redemption,v_admin,'shipped','SM-TRACK-001');
 v_result:=public.shopmore_update_point_redemption(v_redemption,v_admin,'delivered','SM-TRACK-001');
 if v_result->>'status'<>'delivered' then raise exception 'Redemption should move through valid fulfilment states';end if;
 insert into public.products(id,title,category,price,stock,image_url) values('variant-reward-test','Variant Reward Product','Fashion',100,2,'');
 insert into public.product_variants(product_id,attributes,active,stock) values('variant-reward-test','{"size":"M"}',true,2);
 begin
  perform public.shopmore_redeem_product('11111111-1111-4111-8111-111111111111','variant-reward-test',v_address);
  raise exception 'Expected variant product redemption to be rejected';
 exception when others then
  if sqlerrm='Expected variant product redemption to be rejected' then raise;end if;
  if position('specific option' in sqlerrm)=0 then raise;end if;
 end;
end $$;
