# B2B Settlement Reconciliation and Two-Person Approval

This phase adds an administrative control record for eligible supplier commission entries. It is not a payout integration.

## Automatic case creation

When the existing commission ledger transitions to `eligible_for_review`, a database trigger creates one settlement review case. The case freezes the gross amount, ShopMore commission, supplier net and eligibility timestamp. Existing eligible entries are backfilled. The unique ledger reference prevents duplicate cases.

## Reconciliation checks

Before either approval, the server and database independently re-check:
- the commission ledger remains `eligible_for_review`;
- the linked order is marked delivered and independently paid;
- the order has no dispute marker;
- the seven-day eligibility timestamp has passed;
- delivery and eligibility timestamps exist;
- gross amount equals commission plus supplier net;
- live ledger figures and eligibility date match the frozen review snapshot.

A failed check blocks approval and explains the mismatch in the admin queue.

## Two-person control

- The first authorized administrator records the first approval with a mandatory note.
- The case then waits for a second approval.
- A different authorized administrator must record the second approval.
- A single administrator cannot approve both stages.
- Any rejection is also recorded with its administrator, timestamp and note.
- Review transitions are appended to a private audit-event table.

A dual-approved case is labelled `approved_for_manual_processing`. This only means the two-person review record is complete; it does not change the commission ledger or initiate a transfer.

## Financial boundary

- No payment, refund, escrow, payout, bank transfer or automatic supplier settlement is implemented.
- The commission ledger remains `eligible_for_review` after dual approval.
- Entries with a dispute remain `held_dispute` and are not included in the eligible-review trigger.
- Existing retail orders and checkout are unaffected.
- The audit register can be exported as CSV from the admin interface.

## Pilot checklist

1. Allow a non-disputed B2B order to pass its existing delivery and seven-day eligibility process.
2. Confirm exactly one settlement review case is created.
3. Check that gross = commission + supplier net and that the review snapshot matches the current ledger.
4. Record first approval from one administrator.
5. Attempt a second approval from that same administrator and confirm it is rejected.
6. Record second approval from another administrator and verify that the case is marked ready for manual processing only.
7. Confirm that the ledger remains `eligible_for_review`, no payout reference is written, and no payment/transfer call is made.
8. Confirm that a disputed commission remains `held_dispute` and cannot enter this queue.
9. Export the review register and retain it as a manual audit record.
