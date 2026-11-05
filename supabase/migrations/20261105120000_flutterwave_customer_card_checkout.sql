-- Add Flutterwave card checkout for customer orders; payment is confirmed only by verified server webhook.
alter table public.orders add column if not exists flutterwave_tx_ref text;
alter table public.orders drop constraint if exists orders_payment_provider_check;
alter table public.orders add constraint orders_payment_provider_check
  check (payment_provider is null or payment_provider in ('opay','palmpay','flutterwave'));
create unique index if not exists orders_flutterwave_tx_ref_uidx
  on public.orders(flutterwave_tx_ref) where flutterwave_tx_ref is not null;
create index if not exists orders_flutterwave_pending_idx
  on public.orders(payment_status,created_at) where payment_provider='flutterwave';
