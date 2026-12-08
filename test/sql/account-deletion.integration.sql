-- End-to-end checks for the account deletion, referral audit and read-receipt migrations.
begin;

insert into auth.users(id) values
 ('00000000-0000-4000-8000-000000000001'),
 ('00000000-0000-4000-8000-000000000002'),
 ('00000000-0000-4000-8000-000000000003'),
 ('00000000-0000-4000-8000-000000000004'),
 ('00000000-0000-4000-8000-000000000005'),
 ('00000000-0000-4000-8000-000000000006');
insert into public.profiles(id,role) values
 ('00000000-0000-4000-8000-000000000001','customer'),
 ('00000000-0000-4000-8000-000000000002','admin'),
 ('00000000-0000-4000-8000-000000000003','customer'),
 ('00000000-0000-4000-8000-000000000004','customer'),
 ('00000000-0000-4000-8000-000000000005','customer'),
 ('00000000-0000-4000-8000-000000000006','customer');
insert into public.admin_allowlist(user_id) values ('00000000-0000-4000-8000-000000000002');
insert into public.seller_accounts(user_id) values ('00000000-0000-4000-8000-000000000003');
insert into public.supplier_b2b_orders(buyer_user_id) values ('00000000-0000-4000-8000-000000000004');
insert into public.orders(id,user_id,status,first_name,last_name,email,address,city,state)
values ('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001',
 'delivered','Test','Customer','customer@example.test','Road','Lagos','Lagos');
insert into public.discount_redemptions(user_id) values ('00000000-0000-4000-8000-000000000001');
insert into public.messages(created_by) values ('00000000-0000-4000-8000-000000000001');
insert into public.broadcasts(created_by) values ('00000000-0000-4000-8000-000000000001');
insert into public.manual_payment_verifications(verified_by) values ('00000000-0000-4000-8000-000000000001');
insert into public.inventory_adjustments(adjusted_by,adjusted_by_email) values ('00000000-0000-4000-8000-000000000001','customer@example.test');
insert into public.order_delivery_history(changed_by,changed_by_email) values ('00000000-0000-4000-8000-000000000001','customer@example.test');
insert into public.order_refunds(refunded_by) values ('00000000-0000-4000-8000-000000000001');
insert into public.manual_payment_rejections(rejected_by,rejected_by_email) values ('00000000-0000-4000-8000-000000000001','customer@example.test');
insert into public.variant_inventory_adjustments(adjusted_by,adjusted_by_email) values ('00000000-0000-4000-8000-000000000001','customer@example.test');
insert into public.admin_order_notes(created_by,created_by_email) values ('00000000-0000-4000-8000-000000000001','customer@example.test');
insert into public.order_status_history(changed_by,changed_by_email) values ('00000000-0000-4000-8000-000000000001','customer@example.test');
insert into public.customer_referrals default values;
insert into public.customer_referral_review_events(referral_id,referrer_id,referred_user_id,actor_admin_id,decision,reason)
select r.id,'00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000006',
 '00000000-0000-4000-8000-000000000002','approved','review retained'
from public.customer_referrals r;
insert into public.promotion_redemptions(user_id) values ('00000000-0000-4000-8000-000000000001');
insert into public.support_messages(conversation_id,sender_type,is_internal)
values ('20000000-0000-4000-8000-000000000001','customer',false);

-- The read-receipt migration must preserve existing rows and default them unread.
do $$
begin
 if not exists(select 1 from public.support_messages where sender_type='customer' and is_read=false and read_at is null) then
   raise exception 'READ_RECEIPT_DEFAULTS_FAILED';
 end if;
end $$;

-- Only service_role may execute account deletion.
select set_config('request.jwt.claim.role','authenticated',true);
do $$
begin
 begin
   perform public.delete_shopmore_customer_account('00000000-0000-4000-8000-000000000001');
   raise exception 'EXPECTED_SERVICE_ROLE_REJECTION';
 exception when others then
   if sqlerrm <> 'SERVICE_ROLE_REQUIRED' then raise; end if;
 end;
end $$;

select set_config('request.jwt.claim.role','service_role',true);

-- Admin, seller, B2B buyer and open-order identities must be blocked with precise reasons.
do $$
declare v_id uuid; v_expected text; v_actual text;
begin
 foreach v_id in array array[
  '00000000-0000-4000-8000-000000000002'::uuid,
  '00000000-0000-4000-8000-000000000003'::uuid,
  '00000000-0000-4000-8000-000000000004'::uuid
 ] loop
  v_expected := case v_id
    when '00000000-0000-4000-8000-000000000002'::uuid then 'ADMIN_ACCOUNT_REQUIRES_SUPPORT'
    when '00000000-0000-4000-8000-000000000003'::uuid then 'SELLER_ACCOUNT_REQUIRES_SUPPORT'
    else 'B2B_ORDERS_REQUIRE_SUPPORT' end;
  begin
   perform public.delete_shopmore_customer_account(v_id);
   raise exception 'EXPECTED_BLOCK_%',v_expected;
  exception when others then
   v_actual := sqlerrm;
   if v_actual <> v_expected then raise; end if;
  end;
 end loop;
end $$;

insert into public.orders(user_id,status) values ('00000000-0000-4000-8000-000000000005','processing');
do $$
begin
 begin
  perform public.delete_shopmore_customer_account('00000000-0000-4000-8000-000000000005');
  raise exception 'EXPECTED_OPEN_ORDERS_BLOCK';
 exception when others then
  if sqlerrm <> 'OPEN_ORDERS' then raise; end if;
 end;
end $$;

-- A completed customer can be removed while order, redemption and audit history survive.
select public.delete_shopmore_customer_account('00000000-0000-4000-8000-000000000001');
do $$
begin
 if exists(select 1 from auth.users where id='00000000-0000-4000-8000-000000000001') then
   raise exception 'AUTH_USER_NOT_DELETED';
 end if;
 if not exists(select 1 from public.orders where id='10000000-0000-4000-8000-000000000001'
   and user_id is null and email='deleted@account.invalid' and first_name='Deleted') then
   raise exception 'ORDER_HISTORY_NOT_ANONYMIZED';
 end if;
 if not exists(select 1 from public.discount_redemptions where user_id is null) then
   raise exception 'DISCOUNT_REDEMPTION_NOT_RETAINED';
 end if;
 if not exists(select 1 from public.promotion_redemptions where user_id is null) then
   raise exception 'PROMOTION_REDEMPTION_NOT_RETAINED';
 end if;
 if not exists(select 1 from public.customer_referral_review_events
   where referrer_id is null and referred_user_id='00000000-0000-4000-8000-000000000006'
     and actor_admin_id='00000000-0000-4000-8000-000000000002'
     and decision='approved' and reason='review retained') then
   raise exception 'REFERRAL_AUDIT_NOT_RETAINED';
 end if;
 if not exists(select 1 from public.admin_order_notes where created_by is null and created_by_email='Deleted account') then
   raise exception 'ADMIN_NOTE_AUDIT_NOT_RETAINED';
 end if;
 if not exists(select 1 from public.order_status_history where changed_by is null and changed_by_email='Deleted account') then
   raise exception 'STATUS_HISTORY_NOT_RETAINED';
 end if;
 if not exists(select 1 from public.support_messages where is_read=false and read_at is null) then
   raise exception 'SUPPORT_MESSAGE_HISTORY_CHANGED';
 end if;
end $$;

rollback;
