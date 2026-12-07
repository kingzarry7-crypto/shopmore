-- Enforce ShopMore's ₦15,000 minimum for every new customer checkout.
-- The API validates against current catalog prices; this database guard prevents
-- alternate callers from bypassing the minimum.
create or replace function public.enforce_shopmore_customer_order_minimum()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if new.payment_provider = 'flutterwave'
     and coalesce(new.subtotal, 0) < 15000 then
    raise exception 'The minimum order is ₦15,000. Add ₦% more to continue.',
      greatest(0, 15000 - coalesce(new.subtotal, 0));
  end if;
  return new;
end;
$$;

drop trigger if exists enforce_shopmore_customer_order_minimum on public.orders;
create trigger enforce_shopmore_customer_order_minimum
before insert on public.orders
for each row
execute function public.enforce_shopmore_customer_order_minimum();
