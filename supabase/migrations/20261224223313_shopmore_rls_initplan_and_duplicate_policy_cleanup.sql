-- Preserve existing row access rules while evaluating auth.uid() once per statement.
alter policy customer_addresses_self_delete on public.customer_addresses
  using (user_id = (select auth.uid()));
alter policy customer_addresses_self_insert on public.customer_addresses
  with check (user_id = (select auth.uid()));
alter policy customer_addresses_self_select on public.customer_addresses
  using (user_id = (select auth.uid()));
alter policy customer_addresses_self_update on public.customer_addresses
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

alter policy messages_customer_mark_read on public.messages
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
alter policy messages_customer_read on public.messages
  using ((user_id = (select auth.uid())) or private.is_admin());

alter policy order_items_self_read on public.order_items
  using (exists (
    select 1 from public.orders o
    where o.id = order_items.order_id
      and ((o.user_id = (select auth.uid())) or private.is_admin())
  ));
alter policy orders_self_read on public.orders
  using ((user_id = (select auth.uid())) or private.is_admin());
alter policy profiles_self on public.profiles
  using ((id = (select auth.uid())) or private.is_admin());
alter policy saved_items_customer_select on public.saved_items
  using (user_id = (select auth.uid()));

-- Both removed policies duplicated access already granted by the retained policies.
drop policy if exists messages_self_read on public.messages;
drop policy if exists products_seller_self_read on public.products;
