# B2B Controlled Rehearsal Suite

Phase 13 adds an isolated, deterministic rehearsal of the buyer/supplier lifecycle and its dispute and manual settlement controls.

## Run the rehearsal

```bash
npm run test:b2b-pilot-rehearsal
```

The rehearsal uses in-memory fixture records only. It does not import the production Supabase helper, make HTTP requests, invoke payment providers, or write to any database. The fixture's `paymentStatus: paid` is a precondition representing an already-verified test case; the rehearsal never verifies a payment or stores a provider reference.

## Scenarios covered

- Supplier verification, active subscription and approved wholesale listing prerequisites.
- Delivery confirmation only for a shipped and paid fixture order.
- Seven-day dispute window.
- Dispute opening before the deadline, commission moved to `held_dispute`, and idempotent dispute case creation.
- Dispute review decisions do not issue refunds or release commissions.
- Disputes opened after the deadline are rejected.
- Disputed commissions cannot become eligible when the dispute window has elapsed.
- Clean orders become eligible only after the window expires and receive one settlement review.
- Same-administrator second approval is rejected.
- Two distinct approvals create a manual handoff record only; the commission ledger stays `eligible_for_review`.
- Changed settlement snapshots invalidate the approval and prevent handoff.
- Handoff output contains only fully reconciled dual-approved non-disputed fixtures.

## Production contract checks

The suite also checks the relevant SQL functions, dispute-review trigger, settlement-review RPC, finance export and notification routing. These static checks help detect drift between the rehearsal and the production rules, but they are not a live integration test against Supabase.

## Financial boundary

No live order, payment, payment reference, refund, escrow, payout or bank transfer is created or changed. The rehearsal does not enable production checkout or provider payment integration. Retail B2C orders remain separate.
