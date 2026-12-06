-- Restrict SECURITY DEFINER trigger helpers to the trusted server role.
-- These functions are attached to database triggers and are not direct client APIs.
revoke all on function public.create_supplier_b2b_dispute_case_from_event()
  from public, anon, authenticated;
grant execute on function public.create_supplier_b2b_dispute_case_from_event()
  to service_role;

revoke all on function public.create_supplier_b2b_settlement_review()
  from public, anon, authenticated;
grant execute on function public.create_supplier_b2b_settlement_review()
  to service_role;
