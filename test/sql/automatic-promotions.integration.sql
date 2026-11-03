do $$
declare
  u1 uuid := '11111111-1111-4111-8111-111111111111';
  u2 uuid := '22222222-2222-4222-8222-222222222222';
  o1 uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
  o2 uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
  o3 uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3';
  o4 uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4';
  p_category uuid;
  p_product uuid;
  p_expired uuid;
  result jsonb;
begin
  insert into auth.users(id) values (u1),(u2);
  insert into public.promotions(name,discount_type,discount_value,scope,categories,per_user_limit,priority)
  values ('Fashion category 10%','percentage',10,'category',array['Fashion'],1,100)
  returning id into p_category;

  insert into public.orders(id,user_id,subtotal,shipping,total,status,payment_status)
  values (o1,u1,25000,1500,26500,'pending','pending');
  result := public.apply_automatic_promotion(
    o1,u1,25000,
    '[{"product_id":"dress-1","category":"Fashion","line_total":20000},{"product_id":"mug-1","category":"Home","line_total":5000}]'::jsonb
  );
  if (result->>'promotion_applied')::boolean is distinct from true
     or (result->>'discount_amount')::numeric <> 2000
     or (result->>'total')::numeric <> 24500 then
    raise exception 'Category scope / server-calculated discount failed: %', result;
  end if;

  -- Per-user redemption limit: same user cannot redeem this campaign twice.
  insert into public.orders(id,user_id,subtotal,shipping,total,status,payment_status)
  values (o2,u1,25000,0,25000,'pending','pending');
  result := public.apply_automatic_promotion(
    o2,u1,25000,'[{"product_id":"dress-1","category":"Fashion","line_total":25000}]'::jsonb
  );
  if (result->>'promotion_applied')::boolean is distinct from false then
    raise exception 'Per-user redemption limit was not enforced: %', result;
  end if;

  -- Product scope and global redemption cap.
  insert into public.promotions(name,discount_type,discount_value,scope,product_ids,max_redemptions,per_user_limit,priority)
  values ('One product fixed discount','fixed',500,'products',array['shoe-1'],1,5,200)
  returning id into p_product;
  insert into public.orders(id,user_id,subtotal,shipping,total,status,payment_status)
  values (o3,u2,10000,0,10000,'pending','pending');
  result := public.apply_automatic_promotion(
    o3,u2,10000,'[{"product_id":"shoe-1","category":"Fashion","line_total":6000},{"product_id":"hat-1","category":"Fashion","line_total":4000}]'::jsonb
  );
  if (result->>'promotion_applied')::boolean is distinct from true
     or (result->>'discount_amount')::numeric <> 500 then
    raise exception 'Product scope failed: %', result;
  end if;

  insert into public.orders(id,user_id,subtotal,shipping,total,status,payment_status)
  values (o4,u1,10000,0,10000,'pending','pending');
  result := public.apply_automatic_promotion(
    o4,u1,10000,'[{"product_id":"shoe-1","category":"Fashion","line_total":10000}]'::jsonb
  );
  if (result->>'promotion_applied')::boolean is distinct from false then
    raise exception 'Global redemption cap was not enforced: %', result;
  end if;

  -- Coupon discounts cannot stack with an automatic promotion.
  update public.orders set coupon_code='SAVE10', discount_amount=1000
   where id=o4;
  begin
    perform public.apply_automatic_promotion(
      o4,u1,10000,'[{"product_id":"shoe-1","category":"Fashion","line_total":10000}]'::jsonb
    );
    raise exception 'Coupon stacking guard did not reject the order';
  exception when others then
    if sqlerrm not like '%coupon code is already applied%' then raise; end if;
  end;

  insert into public.promotions(name,discount_type,discount_value,scope,ends_at,priority)
  values ('Expired campaign','fixed',100,'all',now() - interval '1 day',500)
  returning id into p_expired;
  -- A new user with no eligible active campaign gets no discount.
  insert into public.orders(id,user_id,subtotal,shipping,total,status,payment_status)
  values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5',u2,1000,0,1000,'pending','pending');
  result := public.apply_automatic_promotion(
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5',u2,1000,
    '[{"product_id":"other","category":"Other","line_total":1000}]'::jsonb
  );
  if (result->>'promotion_applied')::boolean is distinct from false then
    raise exception 'Expired campaign was applied: %', result;
  end if;
end;
$$;
