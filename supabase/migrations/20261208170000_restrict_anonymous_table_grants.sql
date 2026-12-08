-- Least-privilege grants for the public ShopMore API.
-- The application server uses the service-role key for database operations.
-- Keep the anonymous catalogue read path; remove anonymous direct access to
-- customer/order/profile data and all anonymous write-capable table privileges.
--
-- Do not apply until production migration history has been reconciled and
-- endpoint-level smoke tests have passed.

begin;

revoke all privileges on table
  public.orders,
  public.order_items,
  public.profiles
from anon;

-- Revoke every anonymous privilege, including newer PostgreSQL privileges
-- such as MAINTAIN, then restore only SELECT for the public catalogue.
revoke all privileges on table public.products from anon;

-- Explicitly retain only the public catalogue read privilege.
grant select on table public.products to anon;

commit;
