# ShopMore seller payouts and product approval implementation plan

## Scope
Implement on `feature/seller-payouts-product-approval` only. No production migration, live transfer, merge, deployment, or Vercel use.

## Confirmed product rules
- Only sellers with an active, unexpired subscription and active seller status can create or edit product listings.
- Seller submissions and all seller edits are unpublished and enter `pending_review`.
- Only Admin approval can make a seller listing public. Rejection requires a reason; requested changes remain unpublished.
- Admin can suspend/unpublish listings. Public catalogue queries and database policies must exclude unapproved, inactive, or ineligible-seller listings.
- Seller can upload product images; validate type, size, ownership and storage path. Do not accept arbitrary untrusted image URLs as the only upload workflow.
- Seller Sales remains readable after subscription expiry; product creation/edit/publish is blocked.

## Confirmed payout rules
- Flutterwave Transfers, NGN bank payouts.
- Payouts are automatic when the seller's eligible available balance reaches an Admin-configurable minimum threshold.
- Preserve the existing 5% commission calculation and paid-order source of truth.
- Store verified bank beneficiary details securely; mask account numbers in seller and Admin views. Verify account name/details before enabling payouts.
- Create a durable payout batch/ledger record and reserve the underlying commission rows transactionally before calling Flutterwave.
- Use a unique immutable transfer reference per payout; make queueing idempotent. Do not retry an ambiguous/unknown transfer automatically. Query Flutterwave or wait for signed webhook confirmation.
- Initial transfer response NEW/PENDING is not paid. Only verified SUCCESSFUL marks commission rows paid. FAILED releases/resets the reservation according to a safe retry workflow.
- Automatic means no per-payout manual Admin approval. Admin retains configuration, pause/resume, thresholds, seller payout holds, visibility, reconciliation and audit control.
- Never log full account numbers, secret keys, or webhook secrets.

## Seller Sales experience
- Add gross paid sales, ShopMore commission, net seller earnings, available balance, reserved/pending payout, paid total and payout history.
- Date/product/order filters and CSV export where practical.
- Separate payment state from fulfilment/delivery state.
- Show bank payout destination (masked), payout eligibility/threshold, and transfer statuses with references and timestamps.
- Keep sales and history read-only when subscription is inactive.

## Admin experience
- Add private Seller Management and Product Review / Payouts areas.
- Seller-level subscription and account status; seller sales/commission/balance summaries.
- Review, approve, reject with reason, request changes, suspend/unpublish and audit seller products.
- Configure payout minimum, automatic payout enable/pause, per-seller holds, and monitor queued/pending/successful/failed/unknown transfers.
- Reconcile transfer status, inspect references/fees, export payout records, and retain immutable audit events.
- All admin endpoints require the existing server-side admin allowlist check.

## Security and data integrity
- Additive Supabase migration only; preserve existing product, order, seller and commission records.
- RLS must prevent sellers from approving products, editing another seller's data, or reading other sellers' bank/payout data.
- Public read policies must require approved + active listing and eligible seller subscription.
- Use a transaction/RPC with row locking to reserve eligible commission rows and prevent duplicate/overlapping payouts.
- Verify Flutterwave webhook signatures using the current supported signature method; verify transfer status server-to-server before final ledger changes.
- Enforce server-side eligibility on every seller product write and every payout operation.
- No live transfer tests. Use mocks/stubs and Flutterwave test-mode only after explicit credential/test approval.

## Mobile/navigation quality
- Fix route scroll reset on actual route changes; focus the new page heading.
- Audit key seller/admin/checkout actions for >=44px touch targets, disabled/loading feedback, duplicate-submit prevention, and clear success/error states.
- Preserve scroll for same-page controls and avoid disrupting forms.

## Test and verification plan
- TDD for subscription gates, pending-by-default listing, admin-only approval/rejection, homepage visibility, seller isolation, image upload validation, commission eligibility, threshold calculation, transactional payout reservation, idempotency, webhook verification, unknown/failure handling, admin controls, and mobile route behavior.
- Run the full Node test suite, syntax checks, and Cloudflare build if available.
- Inspect diffs and CI. Create a draft PR only after tests pass. Do not merge or deploy without explicit approval.

## Open implementation detail
- Make payout threshold configurable in Admin with a conservative default chosen in code/config and visible before enabling automatic transfers; do not invent or assume Flutterwave funding availability. If the Flutterwave merchant wallet is underfunded or transfers are not enabled/IP-whitelisted, leave payouts queued and alert Admin without marking them paid.
