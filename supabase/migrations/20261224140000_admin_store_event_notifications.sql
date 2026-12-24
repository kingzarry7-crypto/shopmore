-- Admin event alerts: write operational events into the existing admin message inbox.
-- The allowlist is the source of truth; customer sessions never receive admin alerts.

create or replace function private.notify_admin_store_event()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  event_title text;
  event_body text;
  row_data jsonb := to_jsonb(new);
  conversation_subject text;
begin
  if tg_table_name = 'profiles' then
    if coalesce(row_data->>'role', 'customer') <> 'customer' then return new; end if;
    event_title := 'New customer registered';
    event_body := concat(
      'A new customer has created a ShopMore account.',
      E'\nName: ', coalesce(nullif(trim(row_data->>'full_name'), ''), 'Not provided'),
      E'\nEmail: ', coalesce(nullif(trim(row_data->>'email'), ''), 'Not provided'),
      E'\nPhone: ', coalesce(nullif(trim(row_data->>'phone'), ''), 'Not provided')
    );
  elsif tg_table_name = 'orders' then
    if tg_op = 'UPDATE' then
      if old.payment_status is not distinct from new.payment_status then return new; end if;
      if coalesce(new.payment_status, '') <> 'paid' then return new; end if;
      event_title := 'Order payment received';
      event_body := concat('Payment confirmed for order ', coalesce(new.tracking_code, left(new.id::text, 8)), '. Total: ', coalesce(new.currency, 'NGN'), ' ', coalesce(new.total::text, '0'), '. Customer: ', coalesce(new.email, 'Not provided'));
    else
      event_title := 'New order received';
      event_body := concat('A new ShopMore order was placed. Order: ', coalesce(new.tracking_code, left(new.id::text, 8)), '. Total: ', coalesce(new.currency, 'NGN'), ' ', coalesce(new.total::text, '0'), '. Customer: ', coalesce(new.email, 'Not provided'));
    end if;
  elsif tg_table_name = 'seller_accounts' then
    event_title := 'New supplier application';
    event_body := concat('A supplier application was submitted: ', coalesce(nullif(row_data->>'business_name', ''), 'Business name not provided'), '. Verification status: ', coalesce(row_data->>'verification_status', 'pending'), '.');
  elsif tg_table_name = 'contact_messages' then
    event_title := 'New contact message';
    event_body := concat('From: ', coalesce(row_data->>'full_name', 'Not provided'), ' (', coalesce(row_data->>'email', 'No email'), '). Subject: ', coalesce(row_data->>'subject', 'No subject'), E'\n', left(coalesce(row_data->>'message', ''), 700));
  elsif tg_table_name = 'support_messages' then
    if coalesce(row_data->>'sender_type', '') <> 'customer' or coalesce((row_data->>'is_internal')::boolean, false) then return new; end if;
    select subject into conversation_subject from public.support_conversations where id = (row_data->>'conversation_id')::uuid;
    event_title := 'New customer support message';
    event_body := concat('Subject: ', coalesce(conversation_subject, 'Support conversation'), E'\n', left(coalesce(row_data->>'body', ''), 700));
  elsif tg_table_name = 'product_reviews' then
    event_title := 'New product review';
    event_body := concat('A customer submitted a ', coalesce(row_data->>'rating', '?'), '-star review. ', left(coalesce(row_data->>'title', row_data->>'body', ''), 500));
  elsif tg_table_name = 'supplier_product_listings' then
    event_title := 'Supplier product awaiting review';
    event_body := concat('A supplier submitted "', coalesce(row_data->>'title', 'a product'), '" for manual review.');
  elsif tg_table_name = 'supplier_b2b_orders' then
    event_title := 'New B2B supplier order';
    event_body := concat('A new B2B order was placed. Order ID: ', coalesce(row_data->>'id', 'unknown'), '. Total: ', coalesce(row_data->>'currency', 'NGN'), ' ', coalesce(row_data->>'subtotal', '0'), '.');
  elsif tg_table_name = 'newsletter_subscribers' then
    event_title := 'New newsletter subscriber';
    event_body := concat('A visitor subscribed to ShopMore updates: ', coalesce(row_data->>'email', 'email not provided'), '.');
  else
    return new;
  end if;

  insert into public.messages (user_id, title, body, created_by)
  select allowlist.user_id, event_title, left(event_body, 4500), null
  from public.admin_allowlist as allowlist;

  return new;
end;
$$;

revoke all on function private.notify_admin_store_event() from public, anon, authenticated;

-- Replace the older registration-only trigger to avoid duplicate registration alerts.
drop trigger if exists notify_admin_after_customer_profile_created on public.profiles;
create trigger notify_admin_after_profile_created
after insert on public.profiles
for each row execute function private.notify_admin_store_event();

drop trigger if exists notify_admin_after_order_created on public.orders;
create trigger notify_admin_after_order_created
after insert on public.orders
for each row execute function private.notify_admin_store_event();

drop trigger if exists notify_admin_after_order_payment on public.orders;
create trigger notify_admin_after_order_payment
after update of payment_status on public.orders
for each row execute function private.notify_admin_store_event();

drop trigger if exists notify_admin_after_supplier_application on public.seller_accounts;
create trigger notify_admin_after_supplier_application
after insert on public.seller_accounts
for each row execute function private.notify_admin_store_event();

drop trigger if exists notify_admin_after_contact_message on public.contact_messages;
create trigger notify_admin_after_contact_message
after insert on public.contact_messages
for each row execute function private.notify_admin_store_event();

drop trigger if exists notify_admin_after_support_message on public.support_messages;
create trigger notify_admin_after_support_message
after insert on public.support_messages
for each row execute function private.notify_admin_store_event();

drop trigger if exists notify_admin_after_product_review on public.product_reviews;
create trigger notify_admin_after_product_review
after insert on public.product_reviews
for each row execute function private.notify_admin_store_event();

drop trigger if exists notify_admin_after_supplier_listing on public.supplier_product_listings;
create trigger notify_admin_after_supplier_listing
after insert on public.supplier_product_listings
for each row execute function private.notify_admin_store_event();

drop trigger if exists notify_admin_after_b2b_order on public.supplier_b2b_orders;
create trigger notify_admin_after_b2b_order
after insert on public.supplier_b2b_orders
for each row execute function private.notify_admin_store_event();

drop trigger if exists notify_admin_after_newsletter_signup on public.newsletter_subscribers;
create trigger notify_admin_after_newsletter_signup
after insert on public.newsletter_subscribers
for each row execute function private.notify_admin_store_event();
