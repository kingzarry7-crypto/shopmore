-- Optimize existing customer RLS policies without changing who can access each row.
-- Keep the policy predicates identical; evaluate auth.uid() once per statement.
ALTER POLICY customer_addresses_self_delete
  ON public.customer_addresses
  USING (user_id = (SELECT auth.uid()));

ALTER POLICY customer_addresses_self_insert
  ON public.customer_addresses
  WITH CHECK (user_id = (SELECT auth.uid()));

ALTER POLICY customer_addresses_self_select
  ON public.customer_addresses
  USING (user_id = (SELECT auth.uid()));

ALTER POLICY customer_addresses_self_update
  ON public.customer_addresses
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

ALTER POLICY messages_customer_mark_read
  ON public.messages
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

ALTER POLICY messages_customer_read
  ON public.messages
  USING ((user_id = (SELECT auth.uid())) OR private.is_admin());

ALTER POLICY messages_self_read
  ON public.messages
  USING ((user_id = (SELECT auth.uid())) OR private.is_admin());

ALTER POLICY order_items_self_read
  ON public.order_items
  USING (
    EXISTS (
      SELECT 1
      FROM public.orders o
      WHERE o.id = order_items.order_id
        AND (o.user_id = (SELECT auth.uid()) OR private.is_admin())
    )
  );

ALTER POLICY orders_self_read
  ON public.orders
  USING ((user_id = (SELECT auth.uid())) OR private.is_admin());

ALTER POLICY profiles_self
  ON public.profiles
  USING ((id = (SELECT auth.uid())) OR private.is_admin());

ALTER POLICY saved_items_customer_select
  ON public.saved_items
  USING (user_id = (SELECT auth.uid()));

-- These two indexes have the same key columns, sort order and partial predicate.
-- Keep messages_user_unread_created_idx and remove the redundant duplicate.
DROP INDEX IF EXISTS public.messages_unread_idx;
