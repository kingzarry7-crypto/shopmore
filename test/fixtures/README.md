# Product feed regression fixture

`products-live-api-sample.json` preserves the real product object supplied from the live
ShopMore API response on **2026-11-12**.

- Source: `https://shopmore.best/api/products`
- Captured product: `p_mw9juylb` / `men-s-plush-slippers`
- The fixture intentionally retains only the fields needed by the Worker metadata
  and sitemap paths: `id`, `slug`, `title`, `price`, `old_price`, and `stock`.
- Volatile or unrelated product fields are omitted. The product values are not fabricated;
  they are transcribed from the live response excerpt supplied for this regression.

The lowercase kebab-case slug is the canonical slug policy for product URLs.
