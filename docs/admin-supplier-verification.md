# Admin supplier verification workflow

This phase adds ShopMore-admin-only supplier application review.

## Queue
The admin queue lists pending, under-review, needs-information, rejected and verified supplier applications. It returns only business details and masked bank details needed by the authorized reviewer. Raw identity documents and complete bank account details are not stored or returned by this API.

## Actions
- Start review
- Approve
- Reject with a reason
- Request more information with a reason
- Suspend with a reason

Every state change is serialized under a row lock and inserted into the private seller verification event log in the same database transaction. The database function independently checks the persisted admin profile role. The API additionally uses the existing server-side ADMIN_EMAILS allowlist through requireAdmin.

Approval sets verification to verified. Selling activates only when the supplier also has a current active subscription. If the supplier has not subscribed, its seller status remains pending. Subscription payment cannot approve it automatically.

## Safety boundary
This phase does not add supplier public onboarding, listings, wholesale cart or customer checkout. It does not charge a customer or supplier or initiate a payout. Continue to use test-mode payment integrations only in later phases.
