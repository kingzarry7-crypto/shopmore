const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const root = path.resolve(__dirname, '..');
// Tests can supply an isolated destination so parallel test workers never
// delete or overwrite one another's build output. Deployments keep using ./dist.
const output = process.env.CLOUDFLARE_OUTPUT_DIR
  ? path.resolve(process.env.CLOUDFLARE_OUTPUT_DIR)
  : path.join(root, 'dist');
async function build() {
  fs.rmSync(output, { recursive: true, force: true });
  fs.mkdirSync(output, { recursive: true });
  for (const file of ['index.html', 'admin.webmanifest', 'storefront-settings.js', 'support-chat.js', 'support-chat.css', 'shopmore-assistant-avatar.jpg', 'shopmore-assistant-avatar.svg', 'manifest.webmanifest', 'service-worker.js', 'admin.webmanifest', 'robots.txt', 'privacy.html', 'terms.html', 'shipping.html', 'supplier-application.html', 'seller-dashboard.html', 'supplier-listings.html', 'supplier-orders.html', 'wholesale.html']) fs.copyFileSync(path.join(root, file), path.join(output, file));
  fs.cpSync(path.join(root, 'assets'), path.join(output, 'assets'), { recursive: true });
  // Keep the legacy public logo filename available for clients and build checks.
  fs.copyFileSync(path.join(output, 'assets', 'shop-more-mark.svg'), path.join(output, 'assets', 'shop-more-logo.svg'));
  const logo = fs.readFileSync(path.join(root, 'assets', 'shop-more-mark.svg'));
  for (const size of [192, 512]) await sharp(logo, { density: 192 }).resize(size, size, { fit: 'contain' }).png().toFile(path.join(output, 'assets', 'shop-more-icon-' + size + '.png'));
  // Guard all public files referenced by the storefront so they are present in the Worker asset bundle.
  for (const required of ['index.html', 'storefront-settings.js', 'support-chat.js', 'support-chat.css', 'manifest.webmanifest', 'service-worker.js', 'robots.txt', 'privacy.html', 'terms.html', 'shipping.html', 'supplier-application.html', 'seller-dashboard.html', 'supplier-listings.html', 'wholesale.html', 'assets/premium.css', 'assets/product-detail.css', 'assets/promotions-showcase.css', 'assets/promotion-countdown.js', 'assets/promotions-showcase.js', 'assets/promotion-popup.js', 'assets/flash-text-overlay.js', 'assets/shop-more-mark.svg', 'assets/shop-more-logo.svg', 'assets/shopmore-exact-logo-192.png']) {
    if (!fs.existsSync(path.join(output, required))) throw new Error('Required public storefront asset missing from Cloudflare output: ' + required);
  }
  for (const forbidden of ['admin.html', '.env', '.env.example', 'server.js']) if (fs.existsSync(path.join(output, forbidden))) throw new Error('Private file leaked into Cloudflare output: ' + forbidden);
  for (const required of ['shopmore-assistant-avatar.jpg', 'shopmore-assistant-avatar.svg', 'manifest.webmanifest', 'service-worker.js', 'assets/shop-more-mark.svg', 'assets/shopmore-exact-logo-192.png', 'assets/shop-more-icon-192.png', 'assets/shop-more-icon-512.png']) if (!fs.existsSync(path.join(output, required))) throw new Error('Required PWA install asset missing: ' + required);
  console.log('Cloudflare storefront built with ShopMore gold/teal logo icons.');
}
build().catch(error => { console.error(error); process.exitCode = 1; });
