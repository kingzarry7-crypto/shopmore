# Shop More order-management production repair

## Diagnosis

The production checkout path is creating orders and order items. The observed order was created with status `pending`, payment status `pending`, and stock reserved. The later order-management requests fail because the production migration ledger is behind the migrations already committed in this repository.

Production migration ledger inspection (2026-11-03) found these relevant migrations absent:

- `20261103090000_manual_payment_verification_audit.sql`
- `20261103100000_admin_order_notes_and_status_history.sql`
- `20261103110000_inventory_controls.sql`
- `20261103120000_delivery_management.sql`
- `20261103130000_discount_codes_and_redemptions.sql`
- `20261103140000_abandoned_cart_recovery.sql`
- `20261103160000_manual_refund_records.sql`
- `20261103170000_harden_admin_policy_helper.sql`
- `20261103180000_atomic_order_cancellation.sql`

The production database already contains the store-settings table and the migration ledger records `20261103121454 shopmore_store_settings`. The repository also contains `20261103150000_store_settings.sql`. Do not blindly apply that file as a second store-settings migration: reconcile the version/name mismatch first, or verify that it is fully idempotent and mark the file version applied using the supported Supabase migration workflow.

## Failure mapping

- `GET/POST /api/admin/order-activity` fails because `admin_order_notes` and `order_status_history` are absent.
- `PATCH /api/admin/orders` fails because `update_order_fulfilment_with_history` is absent. The cancellation-safe replacement also depends on the inventory release helper from the inventory migration.
- `GET/PATCH /api/admin/delivery` fails because the delivery columns, `order_delivery_history`, and `update_order_delivery_with_history` are absent.
- Checkout's post-create abandoned-cart conversion cannot update `abandoned_carts`; this is a non-fatal follow-up and does not roll back the created order.
- The existing checkout POST and customer payment-reference PATCH both succeeded in the captured production logs. Do not treat a created order as a failed checkout or submit it again.

## Safe rollout sequence

1. Keep the current production orders and payment records unchanged. Do not replay checkout requests or manually mark payments as paid.
2. Reconcile the store-settings migration-version mismatch noted above before using the migration runner.
3. Review and apply the missing migrations in ascending timestamp order using the project's normal Supabase migration workflow. This is a schema rollout, not an application-code deployment.
4. Verify the expected objects exist: `admin_order_notes`, `order_status_history`, `order_delivery_history`, `abandoned_carts`; functions `update_order_fulfilment_with_history`, `update_order_delivery_with_history`, and the stock release helper; and the delivery columns on `orders`.
5. Verify RLS remains enabled and table access remains service-role-only for private admin/audit tables.
6. Run the existing order, payment verification, admin activity, delivery, inventory, cancellation, and abandoned-cart tests.
7. Run a controlled end-to-end test with a test customer/order: create order, submit a dummy transfer reference, verify it remains pending, admin-verification gate, fulfilment history, delivery history, and cancellation/stock release. Never send a real transfer for this test.
8. Only after verification, deploy application changes if any are required. No production deployment or payment confirmation is implied by this runbook.

## Current safety state

This PR only documents and tests the diagnosed migration prerequisites. It does not apply production migrations, alter customer orders, change account/payment settings, deploy, or modify Vercel.
