-- Keep customer card checkout compatible with the orders payment-method constraint.
-- PalmPay manual transfer continues to use payment_method='opay' and payment_provider='palmpay'.
alter table public.orders
  drop constraint if exists orders_payment_method_check;

alter table public.orders
  add constraint orders_payment_method_check
  check (payment_method = any (array['opay'::text, 'cod'::text, 'flutterwave'::text]));
