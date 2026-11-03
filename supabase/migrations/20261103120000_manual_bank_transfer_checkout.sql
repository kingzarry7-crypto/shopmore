-- Manual OPay / PalmPay transfer checkout with a server-owned payment deadline.
alter table public.orders
  add column if not exists payment_provider text,
  add column if not exists payment_expires_at timestamptz,
  add column if not exists payment_reference text,
  add column if not exists payment_submitted_at timestamptz;

alter table public.orders drop constraint if exists orders_payment_provider_check;
alter table public.orders add constraint orders_payment_provider_check
  check (payment_provider is null or payment_provider in ('opay','palmpay'));

create index if not exists orders_manual_transfer_expiry_idx
  on public.orders(payment_expires_at)
  where payment_status = 'pending' and payment_method = 'opay';

