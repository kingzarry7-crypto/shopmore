-- Keep the SECURITY DEFINER policy helper callable only by signed-in users.
-- Anonymous product reads use a simple active-product policy and do not need the helper.
drop policy if exists products_public_read on public.products;
drop policy if exists products_anon_read on public.products;
drop policy if exists products_authenticated_read on public.products;
create policy products_anon_read on public.products
  for select to anon using (active = true);
create policy products_authenticated_read on public.products
  for select to authenticated using (active = true or public.is_admin());

revoke all on function public.is_admin() from public;
revoke all on function public.is_admin() from anon;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_admin() to service_role;

-- Cover foreign keys used by joins and owner-scoped dashboard queries.
create index if not exists idx_broadcasts_created_by on public.broadcasts(created_by);
create index if not exists idx_messages_created_by on public.messages(created_by);
create index if not exists idx_messages_user_id on public.messages(user_id);
create index if not exists idx_order_items_order_id on public.order_items(order_id);
create index if not exists idx_order_items_product_id on public.order_items(product_id);
create index if not exists idx_orders_user_id on public.orders(user_id);
