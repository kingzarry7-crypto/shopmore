# ShopMore supplier integration phase

## What is in this phase

- Provider-specific product-field adapters for AliExpress, CJdropshipping and Alibaba.
- A normalized import-draft shape compatible with the existing private `product_import_drafts` queue.
- A server-side, admin-authenticated status endpoint and a small status panel in the importer.
- Shared validation for HTTPS product/image URLs, source price, currency, stock and exchange rate.
- Landed cost = (supplier price + shipping) × exchange rate.
- Suggested ShopMore price = landed cost × 1.5 (50% markup, rounded up).
- Products remain drafts. The adapters never publish products.

## Important: account APIs are not connected yet

This phase does **not** claim that AliExpress, CJdropshipping or Alibaba live API access is working. The supplier accounts have not been authorized, and their official API credentials, signing/OAuth flows, endpoint access and rate limits have not been configured or verified. The status panel intentionally reports each provider as prepared but not connected. No credentials are stored in the browser or in Supabase.

The adapter functions normalize provider-shaped product records once a verified API client supplies them. They do not scrape supplier websites or pretend to fetch live catalogue data. Live fetch/sync must be added against each account's currently approved official API and tested with that account before enabling the connection.

## Credentials and AI enrichment

When account connections are added, supplier secrets must be configured only as backend runtime secrets (for example, the Cloudflare Worker secret store), never in admin HTML, browser storage, CSV files, Git, or the product database. The exact required secret names and OAuth/signature process must be determined from each provider's approved API integration documentation at connection time.

AI title/description enrichment is not enabled in this phase. It should be a server-side optional step, preserve factual product specifications, and never change source price, stock or supplier identity. Enriched content must still enter the same review queue.

## Review and inventory safeguards

- No supplier sync may auto-publish.
- Supplier stock omitted by a provider must remain zero/unknown rather than being invented.
- Exchange rates must be supplied and checked before conversion to NGN.
- Supplier product IDs should be retained for duplicate detection.
- Approval continues through the existing admin review action only.

## Provider-normalized ingestion endpoint

The admin-only `POST /api/admin/supplier-imports` endpoint now accepts up to 100 product records already returned by an approved supplier API client. It normalizes the selected provider's fields, validates the NGN exchange rate and product data, calculates the existing 50% markup, and inserts the records into `product_import_drafts` as pending review items. Supplier product IDs are used for duplicate suppression when supplied. The endpoint never writes to the public `products` table and returns `published: false`.

This endpoint is an ingestion boundary, not a supplier connector: it does not authenticate to supplier accounts, fetch catalogues, or schedule synchronization. Until official API clients are implemented and authorized, the current CSV import remains the available way to bring products into the queue.

## Official supplier API requirements checked for this phase

These are account-connection prerequisites, not active integrations:

- **CJdropshipping:** install/authorize the API app and create an API key in the CJ account. The current API v2 product catalogue supports keyword search through `/product/listV2`, with up to 100 products per page and optional description/category fields. API calls use the `CJ-Access-Token` header. The authentication documentation has differing lifetime statements in its overview and refresh section, so the implementation must trust the expiry timestamps returned by CJ rather than hard-code a token lifetime.
  - [CJ API key setup](https://www.cjdropshipping.com/my.html#/authorize/API)
  - [CJ authentication](https://developers.cjdropshipping.com/en/api/api2/api/auth.html)
  - [CJ product API](https://developers.cjdropshipping.com/en/api/api2/api/product.html)
- **AliExpress:** product lookup APIs require an app with the relevant API permission group and an authorized session. Access is not equivalent to unrestricted catalogue search; the exact API group must be enabled for the developer app.
  - [AliExpress developer portal](https://open.aliexpress.com/)
  - [Product lookup API](https://developer.alibaba.com/docs/api.htm?apiId=60452)
  - [API permission groups](https://developer.alibaba.com/docs/doc.htm?articleId=120676&docType=1&treeId=727)
- **Alibaba.com:** the official Open API process requires developer registration, app credentials and an authorization-code/access-token flow. Product listing/query scope depends on the developer account and API entitlement; it must be confirmed for the actual account before a catalogue connector is enabled.
  - [Alibaba Open API onboarding](https://developer.alibaba.com/docs/doc.htm?articleId=118416&docType=1&treeId=684)
  - [Alibaba API catalogue](https://developer.alibaba.com/docs/api_list.htm)

The admin status panel links to each provider's setup and official API documentation. No supplier credentials are collected by the panel.
