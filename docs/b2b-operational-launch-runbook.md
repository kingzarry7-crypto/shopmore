# B2B Controlled Pilot Operations Runbook

Phase 14 defines the human operating procedures around the existing supplier, catalogue, order, dispute, reconciliation and readiness controls. It does not activate the marketplace or add a payment, refund, escrow, payout or bank-transfer feature.

## 1. Operating boundary

The B2B pilot is a separate supplier marketplace. Keep supplier wholesale listings and B2B orders separate from the existing ShopMore retail catalogue, retail checkout and B2C order flow.

The admin readiness report is a read-only diagnostic. A `controlled_pilot_ready` result means the records visible to that report passed its represented checks; it is not a launch authorization, an activation flag, or proof that support, suppliers, fulfilment or payment verification are operational.

The current B2B finance tools record reconciliation and dual approval for a separate manual process. They do not hold customer funds in escrow, verify a payment provider, issue a refund, release commission, or transfer money. Do not describe the current workflow as escrow or automated settlement.

## 2. Roles and separation of duties

Before inviting a pilot participant, record the people covering these roles and their escalation contacts:

| Role | Responsibility |
| --- | --- |
| Pilot owner | Approves the cohort, operating hours, order cap, go/no-go decision and incident pause. |
| Supplier reviewer | Reviews supplier identity/business evidence and records verification decisions. |
| Catalogue reviewer | Checks product details, listing quality, wholesale tiers, MOQ and available stock. |
| Order/support operator | Monitors B2B order stages, contacts the buyer and supplier, and records escalations. |
| Finance reviewer A | Performs the first settlement reconciliation review. |
| Finance reviewer B | Independently rechecks the case and may provide the second approval. |

Finance reviewer A and reviewer B must be different administrator accounts. Do not share accounts or let one person provide both approvals. Where staffing is limited, delay the manual handoff until a second authorized administrator is available.

## 3. Pre-pilot go/no-go

Complete these items before controlled buyer invitations:

1. Name the pilot owner and the people covering supplier review, support, disputes and finance review.
2. Set and publish the pilot support hours, contact channel, response targets, maximum supplier count, buyer cohort and order-volume cap. These are operating decisions, not application-enforced limits.
3. Confirm that the selected suppliers have completed manual verification, have an active unexpired subscription and use an active plan with a configured commission rate.
4. Review every listing planned for the pilot. Confirm its approval status, product details, wholesale price tiers, minimum order quantity and available stock.
5. Run the isolated rehearsal: `npm run test:b2b-pilot-rehearsal`.
6. Run **Admin → Suppliers → B2B controlled-pilot readiness**. Save the report date, result, blockers and warnings in the pilot log.
7. Resolve every blocker. Treat an unavailable, unreadable or truncated readiness source as **no-go**. Narrow the report only where the underlying tool supports a narrower period; do not ignore a failed check.
8. Confirm that all operators understand that payment verification is separate and that no automated payout or refund is available.

A green diagnostic alone is not enough to start. The pilot owner must record a separate decision after the operational checks above.

## 4. Manual supplier verification

Use the **Admin → Suppliers → Supplier verification** queue. Review the actual application evidence; do not approve a supplier from a business name, social profile, phone call or bank-account suffix alone.

For each application:

1. Confirm that the applicant is authorized to represent the named business. Compare the submitted identity/business evidence with the business name, contact name, contact phone and business address shown in the review record.
2. Check the CAC registration information where applicable, and confirm that any licence or authorization required for the product category is current. Escalate unclear or regulated-product cases instead of guessing.
3. Confirm that the contact details can be reached and that the business can reasonably fulfil the proposed wholesale orders.
4. Review the submitted identity and bank verification references only in the approved restricted evidence store. The admin screen shows limited bank-account information (such as the last four digits); this is not proof of account ownership or payout authorization. Do not copy full identity documents or bank details into review notes, email threads, public support messages or CSV exports.
5. Record a concise, factual decision reason. Use **Start review** while checking; **Needs information** when specific evidence is missing; **Approve** only when the review is complete; **Reject** when the application fails the documented review; and **Suspend** when a verified supplier later presents a material risk. The API requires a reason for information requests, rejection and suspension.
6. If information is incomplete or inconsistent, leave the seller unverified and request the exact missing item. Do not grant selling access to resolve a support complaint.

Verification and sell access are separate controls. A supplier must also have an active subscription with a future period end and an active selected plan with a configured commission rate. Recheck those fields before the supplier enters the cohort.

## 5. Wholesale listing moderation

Use **Admin → Suppliers → Supplier product moderation**. Review every listing independently, even when the supplier is already verified.

Check that:

- the product title, description, category, brand/SKU and product image describe the same item;
- the offer is suitable for wholesale and the supplier can fulfil it;
- minimum order quantity, available quantity and every wholesale price tier are internally consistent;
- the selected tier covers the MOQ and the available stock is sufficient for the advertised quantity;
- no prohibited, counterfeit, misleading or unsafe product is being admitted; escalate uncertain categories.

Move a new listing into review before approval. Use **Needs information**, **Reject** or **Suspend** with a clear reason when appropriate. Approval places the listing in the private B2B catalogue review path; it does not publish the supplier product into B2C customer search or retail checkout.

Recheck an approved listing when the supplier changes price tiers, MOQ, quantity, product claims or fulfilment capability.

## 6. B2B order monitoring and customer support

Use the **B2B Orders** admin view as an operational queue. It is read-only: payment verification, refunds, supplier payouts and transfers are not available from that view. It returns at most 200 recent orders per request and may report `has_more`; do not treat one page as a complete historical register.

Check new activity at the start and end of each published support day, and after any buyer/supplier escalation. Record the order ID, current status, next owner, last contact and next follow-up time in the pilot log.

| Order status | Operator action |
| --- | --- |
| `requested` | Confirm the supplier has received the request and respond to the buyer with the next update time. |
| `accepted` | Confirm the supplier can meet the agreed product, quantity and fulfilment commitment. |
| `rejected` / `cancelled` | Check that the reason is recorded and that the buyer has received an update. |
| `paid` | Treat the status as a recorded state only. Payment verification is a separate, controlled process; a screenshot or supplier assertion is not proof. |
| `processing` | Check stock allocation and supplier progress. |
| `shipped` | Check that carrier and tracking details are recorded and shared with the buyer. |
| `delivered` | Retain the delivery evidence and note the seven-day dispute window. Do not treat the commission as eligible before the recorded window expires. |
| `disputed` | Open or locate the corresponding administrative dispute case and ensure the related commission remains held. |

The order workflow exposes payment states such as `not_started`, `pending`, `paid`, `failed` and `refunded`. The monitoring screen does not verify those states or enable payment actions. Escalate any disagreement between a displayed payment state and the separately approved verification record; do not edit the order status to make the dashboard look correct.

For delivery, retain the carrier reference and buyer/recipient confirmation through the approved support process. A delivered state starts the seven-day dispute period. If delivery evidence is missing or disputed, escalate it instead of advancing the case manually.

## 7. Dispute handling

Use the authenticated administrative B2B dispute review process. The review queue defaults to open and under-review cases and exposes the order context and event history.

1. Acknowledge the buyer and supplier separately using the published support channel.
2. Preserve the order ID, dispute reason, timestamps, order events, tracking/delivery evidence and relevant messages in the approved restricted case record.
3. Move a new case to **under review** only after an operator has taken ownership.
4. Review both parties' evidence fairly. Record a factual note for each decision; the administrative action requires a note between 5 and 2,000 characters.
5. Use only the supported review decisions: start review, resolve for buyer, resolve for supplier, or close with no action.
6. Confirm the case and its event history are visible after the decision. Re-run readiness/reconciliation checks if a dispute or ledger mismatch is discovered.

A dispute decision is an administrative record, not a refund or financial transfer. A commission associated with a disputed order must remain in `held_dispute` (or be in the separately recorded reversed state where applicable). Do not promise a refund, release commission, or change a settlement state from the dispute queue.

## 8. Commission reconciliation and manual handoff

The settlement review is a control record for a separate manual process. Work a case only when all of the following are true:

- the B2B order is marked delivered and paid in the system, and the payment has been separately verified under the approved process;
- delivery and eligibility timestamps exist, and the seven-day dispute period has elapsed;
- the order has no dispute marker and the commission is `eligible_for_review`;
- gross amount equals commission plus supplier net to the cent;
- live ledger amounts and eligibility timestamp still match the frozen review snapshots;
- two different administrator accounts approve the case, each with a meaningful reconciliation note.

Use the settlement review queue to inspect the live reconciliation result before each approval. A changed snapshot, missing timestamp, open dispute, failed payment/delivery condition or arithmetic mismatch is a hard stop. Do not bypass a disabled approval button or retry with altered amounts.

After the second distinct approval, the case may be marked `approved_for_manual_processing`. This does not change the commission ledger or send money.

Run the B2B finance report for the relevant ledger-posting period. Review every exception and the `handoff_ready` status. If the report reached its 5,000-row cap or reports truncation, narrow the date range and rerun before using it. Export the approved handoff CSV only for fully reconciled, dual-approved rows. The exports deliberately exclude bank details and payment references; they are audit/reconciliation records, not payment instructions.

Any later manual payment process requires its own separately authorized procedure, verified beneficiary details, independent payment approval and external confirmation. That process is not implemented by this phase. Do not initiate or claim a payout from the admin report, review record or CSV.

## 9. Support targets and escalation

The pilot owner must publish the actual coverage hours and escalation contacts before inviting users. The following are suggested internal targets for a small controlled pilot, not product-enforced service levels:

| Severity | Example | Suggested handling target |
| --- | --- | --- |
| P0 — Critical | Suspected account compromise, exposed identity/bank data, unauthorized financial activity or evidence of a systemic security issue | Stop new pilot invitations immediately, preserve evidence, restrict affected access and escalate to the owner/engineering lead immediately. |
| P1 — High | Duplicate or missing orders, inconsistent order/ledger amounts, unsafe settlement state, widespread checkout or notification failure | Pause affected pilot activity and all related manual handoffs; notify the owner/engineering lead within one hour. |
| P2 — Normal | A single order is delayed, tracking is missing, or one buyer/supplier cannot access an expected update | Assign an owner and acknowledge within one business day. |
| P3 — Low | Copy, image or non-blocking catalogue presentation issue | Log it and schedule it into the next planned review. |

For every B2B incident, create a record in **Admin → B2B incidents**. Select a severity and category, write a factual summary, link the B2B order or supplier ID where relevant, assign an authorized administrator and set the next update due time. The assignment selector lists only accounts that appear in both the server-configured `ADMIN_EMAILS` allowlist and the protected `admin_allowlist` table; arbitrary profile UUIDs are rejected by the API and database. When administrator access is removed, the assigned incident is automatically unassigned and an audit event records why. Use the incident's update form to record status, severity, assignment and follow-up changes; every update requires a note and is added to its audit history. Incident audit history loads on demand, 100 events at a time; use **Load older history** to page through the complete event timeline. A failed history request must be retried rather than treated as an empty history. Use the queue filters to review open, investigating and monitoring cases, or narrow ownership to **Assigned to me**, **Unassigned**, or one authorized administrator. Narrow incidents by **Opened from (WAT)** and **Opened to (WAT)** to include the selected calendar dates in West Africa Time (UTC+1); an opened-to date includes the entire selected day. Date filters are validated by the API and applied before cursor pagination. Changing either date returns the queue to its first page. Use **All categories** or select a category such as supplier, fulfilment, dispute, settlement, security or platform to narrow the incident list. The API accepts only the known incident categories and applies the category filter before cursor pagination; changing category returns the queue to its first page. The current-page CSV export follows the category filter as well. Use **Load analytics** to review status, severity and category counts for the full filtered result, plus the last eight Monday-to-Sunday activity weeks in WAT. The active workload section shows active, overdue and P0/P1 counts by configured administrator, including administrators with no active assignments. It uses current admin allowlist email labels and never exposes raw user IDs in the workload report. This report is separate from the visible-page metric cards. It analyzes up to 5,000 matching records; when the cap is reached, the screen marks the report as partial and requires narrower filters before its counts are treated as complete. Refresh the report after incident updates or changes to the filters. Use **Export analytics CSV** to download the loaded aggregate report, its WAT weekly totals and the active filter values. The export records whether the report is complete or partial and includes the exact matching total when known. It does not include individual incident descriptions, identifiers or audit notes. Assignment and other filters are applied by the server before pagination. Use **Older incidents** and **Newer incidents** to move through every matching page; each page contains up to 100 incidents and uses the immutable creation timestamp plus incident ID as its cursor, so changing an incident's status or owner does not move it between pages. Newly created incidents appear on the first page after refresh. The active, P0/P1, overdue and unassigned summary cards describe only the currently visible page, not the total across all matching pages. Do not assume that the first page is the complete historical register. Use **Export current page CSV** to create a filtered snapshot of the visible incident page (up to 100 incidents). For a single file across every matching page, use **Export all matching CSV (max 5,000)**. This admin-only, read-only export reuses the active server-side status, severity, category, assignment, overdue and WAT date filters, and follows the stable creation-time cursor internally. It includes at most the 5,000 newest matching rows; it reports the exact matching total when available and marks capped output as partial instead of presenting it as complete. Narrow the filters and export again when more than 5,000 records match. Both exports exclude incident descriptions and audit notes; keep detailed evidence in the approved restricted case record. Use **Overdue only** to see active cases whose explicitly scheduled next-update time has passed. An incident without a next-update time is not counted as overdue, but remains visible as active/unassigned as applicable. Resolved and closed incidents are excluded from overdue counts. These are timestamp-based queue indicators only: they do not send reminders, escalate automatically, or impose a product-enforced response SLA. Keep sensitive evidence in restricted storage, not in the general incident summary or incident notes. The report also summarizes configured administrators, administrators with active assignments, average and highest active workload, and active unassigned incidents. These are read-only indicators; administrators must make any assignment decisions manually. The analytics report also groups active incidents by age since creation (under one day, one to three days, three to seven days, seven to thirty days and over thirty days). Resolved and closed incidents are excluded; records without a valid creation timestamp are not placed in an age bucket. The same aggregate buckets appear in the analytics CSV. The report also shows update freshness for active incidents, measured from `updated_at` (the timestamp refreshed by each recorded case update): updated within one day, no update for one to three days, three to seven days, over seven days, and unknown/future timestamps. Resolved and closed incidents are excluded. Unknown or future timestamps are shown separately rather than assumed current. This is a read-only indicator and does not send reminders or escalate cases automatically; the same buckets are included in the analytics CSV. The analytics report also summarizes completed-incident turnaround from `created_at` to `resolved_at` (or `closed_at` for a case closed without a resolution timestamp). It shows timed completed incidents, average and median elapsed hours, and duration buckets of under one day, one to three days, three to seven days, seven to thirty days, and over thirty days. Resolved/closed records with missing, invalid, backwards or future completion timestamps are reported as unknown and are excluded from the duration averages. The completion breakdown is also included in the aggregate CSV.

If a financial or data-security incident is suspected, stop the affected manual handoff and new invitations; do not attempt an improvised refund, payout or database correction. Preserve relevant logs and event history, restrict access where appropriate, and escalate to the pilot owner and engineering lead. If the issue requires a product-level pause, use a separately reviewed engineering/configuration change: this phase does not add a global B2B kill switch.

## 10. Daily and weekly operating cadence

**Each support day**
- Review new supplier applications, listing submissions and new B2B order requests.
- Check requested, accepted, processing and shipped orders for overdue next actions.
- Review new disputes and ensure each disputed order has a review case and held commission.
- Review settlement exceptions and snapshot/reconciliation failures; do not approve around a blocker.
- Record the day's counts, incidents, unresolved items and next owners in the pilot log.

**Each week**
- Re-run the controlled rehearsal after relevant code changes.
- Run the pilot readiness diagnostic and retain the dated result, warnings and blockers.
- Review supplier subscription expiry, product availability, listing changes and support trends.
- Review open incidents and access to restricted supplier evidence.
- Have the pilot owner decide whether to continue, narrow, pause or end the cohort.

## 11. Pilot log template

Copy this section into the approved restricted operations log for each support day:

- Date and coverage window (WAT):
- Pilot owner and operators on duty:
- Invited suppliers / buyers and current cohort cap:
- New supplier applications / verified / needs-information / rejected:
- Listings reviewed / approved / rejected / suspended:
- New B2B orders / requested / processing / shipped / delivered / disputed:
- Orders requiring follow-up (ID, owner, next update):
- Open disputes and evidence location:
- Settlement reviews pending first approval / second approval / dual approved / rejected:
- Finance report period, generated time, truncation status and exception count:
- Incidents (ID, severity, owner, next update):
- Readiness result, blockers and warnings:
- Go / no-go / pause decision and approving owner:

## 12. Final launch sign-off

Do not describe the B2B marketplace as launched until the pilot owner has recorded all of the following: approved cohort and cap; staffed support/escalation coverage; manually verified suppliers; active subscriptions; moderated listings; completed isolated rehearsal; successful current readiness diagnostic with no blockers or truncation; tested dispute ownership and held-ledger handling; two-person settlement review training; and a documented decision about the separate payment-verification and manual-payment process.

Retail B2C operations remain separate throughout. This runbook is an operating procedure, not evidence that live supplier records have been audited or that the controlled pilot is currently ready.
