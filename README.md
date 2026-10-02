# Shop More

Shop More is a responsive single-page ecommerce storefront for Nigeria. It includes a product catalog, search, category filters, sorting, product details, wishlist, cart, checkout, order confirmation and order history.

## Included

- Responsive storefront layout
- Eight sample products across Fashion, Electronics, Home, Beauty and Grocery
- Search, category filtering and sorting
- Product details with option, color and quantity controls
- Wishlist
- Cart with quantity controls and free-delivery threshold
- Checkout form with online-payment or pay-on-delivery selection
- Order confirmation and browser-based order history
- No external fonts, image hosts or frontend package dependencies
- Vercel SPA rewrite configuration

## Run locally

Use any static server, for example: python3 -m http.server 3000

Then open http://localhost:3000.

## Production boundary

The storefront flow works in the browser, but this repository does not yet process live card payments or persist orders on a server. Before accepting real money, connect a server-side database, inventory, customer authentication, and a payment provider such as Paystack or Flutterwave. Payment confirmation and order creation must be verified server-side.

The storefront CSS and JavaScript are embedded in index.html so deployment stays portable and dependency-light.
