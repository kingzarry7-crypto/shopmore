# ShopMore supplier integration phase

## What is in this phase

- Provider-specific product-field adapters for AliExpress, CJdropshipping and Alibaba.
- A normalized import-draft shape compatible with the existing private `product_import_drafts` queue.
- A server-side, admin-authenticated status endpoint and a small status panel in the importer.
- Shared validation for HTTPS product/image URLs, source price, currency, stock and exchange rate.
- Landed cost = (supplier price + shipping) × exchange rate.
- Suggested ShopMore price = landed cost × 1.5 (50% markup, rounded up).
- Products remain drafts. The adapters never publish products.

## Current supplier connection state

The API clients and admin routes are present in this PR, but each one remains dormant until the corresponding account credentials are configured as private backend runtime secrets. This PR does not create or configure supplier accounts, and no credentials are included in browser code, CSV files, Git or the product database.

- **CJdropshipping:** catalogue search, product/SKU detail, inventory validation and freight calculation. Requires `CJ_API_KEY`. The final import rechecks stock and freight, then saves only a private review draft.
- **AliExpress:** affiliate catalogue search requires `ALIEXPRESS_APP_KEY` and `ALIEXPRESS_APP_SECRET`. The separate SKU, stock and freight APIs also require the authorized buyer/dropshipper session `ALIEXPRESS_SESSION_KEY`. The final import rechecks those values and saves only a private review draft.
- **Alibaba.com:** buyer supplier-history lookup requires `ALIBABA_APP_KEY`, `ALIBABA_APP_SECRET` and `ALIBABA_SESSION_KEY`. It lists previous Trade Assurance suppliers and products previously ordered from them. It is not general Alibaba catalogue search and does not import products because it lacks current exact price, stock and freight confirmation.

The connection-status endpoint reports which set of backend settings is present but never returns their values. A configured-secret flag is not proof that the provider has granted the required API permissions; account authorization and live API behavior still need to be verified against the actual account.

## Backend credentials and AI copy editing

Supplier credentials must be configured only as private backend runtime secrets. Never put keys, app secrets, access sessions or refresh tokens in admin HTML, browser storage, CSV files, Git, or the product database.

The importer also offers an explicit **Improve text with AI** action on pending drafts. It uses the existing backend OpenAI-compatible settings: `OPENAI_API_KEY` (or `AI_API_KEY`), optional `OPENAI_BASE_URL`, and `OPENAI_MODEL`. It updates only the pending draft's title and description. The administrator must still review the result and approve the draft separately.

## Review and inventory safeguards

- No supplier sync may auto-publish.
- Supplier stock omitted by a provider must remain zero/unknown rather than being invented.
- Exchange rates must be supplied and checked before conversion to NGN.
- Supplier product IDs should be retained for duplicate detection.
- Approval continues through the existing admin review action only.

## Provider-normalized ingestion endpoint

The admin-only `POST /api/admin/supplier-imports` endpoint now accepts up to 100 product records already returned by an approved supplier API client. It normalizes the selected provider's fields, validates the NGN exchange rate and product data, calculates the existing 50% markup, and inserts the records into `product_import_drafts` as pending review items. Supplier product IDs are used for duplicate suppression when supplied. The endpoint never writes to the public `products` table and returns `published: false`.

This endpoint remains a generic ingestion boundary for future provider clients and batch integrations. It does not itself authenticate to supplier accounts. The CJdropshipping and AliExpress endpoints now perform their own provider-specific checks before writing a single item into the same private review queue. CSV remains available as a fallback for suppliers without an enabled connector.

## Official supplier API scopes used by this phase

The connectors below are implemented behind account-specific backend secret checks. Provider account authorization and permission approval are still required before live calls can succeed:

- **CJdropshipping:** install/authorize the API app and create an API key in the CJ account. The current API v2 product catalogue supports keyword search through `/product/listV2`, with up to 100 products per page and optional description/category fields. API calls use the `CJ-Access-Token` header. The authentication documentation has differing lifetime statements in its overview and refresh section, so the implementation must trust the expiry timestamps returned by CJ rather than hard-code a token lifetime.
  - [CJ API key setup](https://www.cjdropshipping.com/my.html#/authorize/API)
  - [CJ authentication](https://developers.cjdropshipping.com/en/api/api2/api/auth.html)
  - [CJ product API](https://developers.cjdropshipping.com/en/api/api2/api/product.html)
- **AliExpress:** the official affiliate `aliexpress.affiliate.product.query` method is labelled free and does not require a seller authorization session, but it still needs a registered developer app, app key/secret and a signed request. This affiliate route provides catalogue discovery only. Dropshipping product/variant, inventory and freight APIs are separate capabilities and require the appropriate app permissions and/or authorized session.
  - [AliExpress developer portal](https://open.aliexpress.com/)
  - [Official affiliate product query](https://developer.alibaba.com/docs/api.htm?apiId=45803)
  - [Dropshipper product lookup](https://developer.alibaba.com/docs/api.htm?apiId=60452)
  - [API permission groups](https://developer.alibaba.com/docs/doc.htm?articleId=120676&docType=1&treeId=727)
- **Alibaba.com:** the official Open API process requires developer registration, app credentials and an authorization-code/access-token flow. Product listing/query scope depends on the developer account and API entitlement; it must be confirmed for the actual account before a catalogue connector is enabled.
  - [Alibaba Open API onboarding](https://developer.alibaba.com/docs/doc.htm?articleId=118416&docType=1&treeId=684)
  - [Alibaba API catalogue](https://developer.alibaba.com/docs/api_list.htm)

The admin status panel links to each provider's setup and official API documentation. No supplier credentials are collected by the panel.

## CJdropshipping API client and freight quotes

The CJ connector now has an authenticated server-side API client using the official API v2 endpoints. It supports Product List V2 keyword search, product detail/variant lookup, the dedicated real-time inventory-by-product endpoint and freight calculation. It treats only inventory rows with `verifiedWarehouse: 1` as eligible stock; unverified factory stock is not offered for one-unit dropshipping. Access tokens are cached in process memory, refreshed using CJ's returned refresh token and expiry timestamp, and never sent to the browser or written to Supabase. Product searches are limited by the API's supported page/size values; the admin search route caps page size at 20.

The following admin-only endpoints are implemented:
- `POST /api/admin/cjdropshipping/search` — search the live CJ catalogue.
- `POST /api/admin/cjdropshipping/product` — load product variants and countries with verified real-time stock for one CJ product.
- `POST /api/admin/cjdropshipping/shipping-quote` — quote a selected variant and quantity from an available stock country to a destination country. The response converts the returned USD shipping amount to NGN using the supplied exchange rate and is explicitly quote-only. It does not create or pay for any order.

These routes return a clear not-connected response until `CJ_API_KEY` is configured as a private backend runtime secret on the ShopMore API runtime. Never paste the key into the storefront, admin page, Git, this chat or the Supabase database. This PR does not set the secret and does not make any live calls without it. AliExpress and Alibaba still require their own approved developer app scopes and OAuth/signing clients.

CJ source prices and freight are quoted in USD. Freight is variant-, origin-, destination- and quantity-specific. Search results alone are not enough to calculate landed cost; ShopMore must use a live freight quote before treating the 50% markup selling price as final. CJ's basic freight calculation is indicative and the supplier may require more detailed address/zip inputs for a more accurate quote.

A fourth CJ route, `POST /api/admin/cjdropshipping/import`, finalizes a catalogue selection into the private ShopMore queue. It fetches the product again, calls `GET /product/stock/getInventoryByPid` to verify that the chosen variant still has enough verified stock in the selected origin country, requests a fresh freight calculation, and uses the selected currently available shipping method's USD charge in the landed-cost formula. A stale or unavailable quote is rejected. This route writes only to `product_import_drafts`; it never creates a ShopMore product or a CJ order.

## AliExpress official affiliate catalogue search

The official `aliexpress.affiliate.product.query` API is a free marketplace affiliate-catalogue search method, labelled by the official documentation as not requiring a seller authorization session. It still requires an approved developer application and app key/secret. The client signs each request using the documented TOP `hmac` (HMAC-MD5) algorithm and sends the request to `https://eco.taobao.com/router/rest`. Searches are targeted to Nigeria (NG) and return official catalogue price, product title, images, category, sales/rating hints and delivery-day text when supplied.

Backend-only settings:
- `ALIEXPRESS_APP_KEY`
- `ALIEXPRESS_APP_SECRET`
- optional `ALIEXPRESS_TRACKING_ID`

The admin-only `POST /api/admin/aliexpress/search` endpoint uses the affiliate product query for discovery only. Its results are not import-ready by themselves. When `ALIEXPRESS_SESSION_KEY` is available, the admin can load product details through the separately authorized dropshipper API, verify SKU stock and calculate freight before importing. App credentials and the session are never returned to the browser.

The AliExpress affiliate search flow is marked `catalogue_search_enabled` when its app key and secret exist; `import_enabled` becomes true only when a separate `ALIEXPRESS_SESSION_KEY` is configured. CJ import becomes enabled only when its backend API key is configured. Alibaba buyer history may be enabled with its app credentials and buyer session, but it is never marked product-import enabled because the history API does not provide a current exact price, stock and freight quote.

## Optional AI writing assist for supplier drafts

The importer now offers an explicit **Improve text with AI** action on pending review drafts. It uses the existing backend OpenAI-compatible settings: `OPENAI_API_KEY` (or the existing fallback `AI_API_KEY`), optional `OPENAI_BASE_URL`, and `OPENAI_MODEL`. These settings stay server-side.

The endpoint re-reads the draft and only updates `title` and `description`, with a second pending-status filter on the database update. It instructs the model to preserve product facts and not invent specifications, warranties, compatibility, certifications, delivery promises, stock or pricing. If the draft is no longer pending, the update is rejected. Price, shipping, markup, stock, supplier identifiers, status and product rows are not changed. AI copy editing does not publish the item; the administrator must still review and approve it separately.

## AliExpress authorized dropshipper product and freight flow

In addition to affiliate catalogue search, the PR now has a separate server-side authorized dropshipper client using the official:
- `aliexpress.ds.product.get` product-detail API, which returns SKU IDs, SKU-level price and stock fields.
- `aliexpress.logistics.buyer.freight.calculate` freight API, which calculates shipping using product ID, quantity, origin country, destination country and price/currency.

The admin flow is: affiliate search → load the product through the authorized dropshipper API → select a SKU with a verified positive stock count and USD price → calculate one-unit freight to Nigeria → add the SKU to the private review queue. The final import endpoint re-fetches the product, verifies the SKU and stock again, obtains a fresh freight quote, and writes only to `product_import_drafts`. It does not call AliExpress order-placement APIs or create a supplier order.

The dropshipper routes require the app credentials above plus `ALIEXPRESS_SESSION_KEY`, all configured only as private backend secrets. The user authorization/session must be obtained and maintained according to the AliExpress developer account's approved permissions. This PR does not set that session or pretend that affiliate app credentials alone authorize dropshipper product and freight endpoints.

The importer currently uses a one-unit freight calculation so that the quote is not incorrectly treated as a per-unit cost when freight is calculated for a larger quantity. It converts the returned USD item price and USD freight into NGN using the administrator-supplied exchange rate, applies the existing 50% markup, and requires the normal admin review before publishing.

## Alibaba buyer supplier-history API

The Alibaba.com Open API documents two buyer-side endpoints that require authorization:
- `alibaba.procurement.mysupplier.list` returns the list of suppliers from previous Trade Assurance orders.
- `alibaba.procurement.supplier.items.get` retrieves products previously ordered from one of those suppliers.

The admin-only endpoints are:
- `POST /api/admin/alibaba/suppliers` — list the buyer account's prior suppliers.
- `POST /api/admin/alibaba/supplier-products` — retrieve the product history for a selected encrypted supplier reference.

The integration uses `ALIBABA_APP_KEY`, `ALIBABA_APP_SECRET` and `ALIBABA_SESSION_KEY`, configured only as private backend secrets. This is intentionally **supplier history**, not general Alibaba product search. The API's product response contains a historical `price_range`; it does not verify today's exact unit price, stock availability or freight. The admin panel therefore displays these records as research-only and does not add them to the review queue. A fresh exact supplier quote and shipping/stock validation would be needed before calculating ShopMore's landed cost and 50% markup.

### AliExpress SKU minimum-order handling

The dropshipper product API exposes `sku_bulk_order`, the supplier's minimum batch quantity. ShopMore's current landed-cost import is priced as one retail unit plus one-unit freight. Therefore, SKUs with a supplier minimum above one are shown as not eligible and blocked again by the server at both quote and import time. The importer does not divide a bulk order price or freight charge into an assumed per-unit cost.
