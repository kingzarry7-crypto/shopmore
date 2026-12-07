# B2B Controlled Pilot Readiness Gate

Phase 12 adds an admin-only, GET-only, read-only readiness report. It audits the existing supplier marketplace controls as one flow and does not create a pilot activation flag.

## Checks

- Supplier account must be manually verified, active, on an active subscription with a future period end, and linked to an active plan with a configured commission rate.
- Approved wholesale listings must belong to an operational supplier, have enough available stock to satisfy the minimum order quantity, and have a usable wholesale tier.
- Every disputed B2B order must have a corresponding administrative dispute review case.
- Disputed commissions must remain held (or already reversed), and every ledger line must balance gross = commission + supplier net.
- Every commission marked `eligible_for_review` must have a settlement review whose frozen gross, commission, supplier-net and eligibility snapshots still match the live ledger.
- Every review marked `approved_for_manual_processing` must contain two distinct approvers and both approval timestamps, while its commission ledger remains eligible for manual processing.

## Fail-closed handling

Each source table is read using stable, paged queries up to 5,000 rows. A one-row probe checks for data beyond the cap. Any unreadable or truncated source prevents a positive readiness result. The response reports counts and blockers without returning buyer, bank or payment reference details.

## Meaning of readiness

`ready_for_controlled_pilot` means the current supplier, catalogue and workflow records meet the checks represented here. It is not a production launch approval and does not enable customer checkout, provider payment collection, payment verification, refunds, escrow, supplier settlement or payouts.

No B2B buyer payment-verification flow is enabled in this phase. The B2B wholesale request flow is payment-disabled; any future supplier payment integration must be separately designed and authorized. Supplier payouts remain a separate ledger process and are not customer checkout.

## Pilot operating checklist

1. Review every supplier application and supporting documents manually before marking the supplier verified.
2. Confirm the supplier subscription is active and the chosen plan's commission terms are configured.
3. Moderate each supplier listing and inspect its wholesale tiers, minimum order quantity and stock.
4. Run a controlled order lifecycle rehearsal without collecting live funds.
5. Open a dispute in the rehearsal and verify the review case appears and related commission stays held.
6. Test settlement review with two different administrator accounts; verify no payment or payout is initiated.
7. Run this readiness report again and resolve every blocker before a controlled pilot.
8. Keep the production payments and payout boundary unchanged until the separate financial integration and authorization phase is completed.

No schema migration is required. The endpoint is routed through the existing server-side admin allowlist and service-role data access.
