const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
// Tests can supply an isolated destination so parallel test workers never
// delete or overwrite one another's build output. Deployments keep using ./dist.
const output = process.env.CLOUDFLARE_OUTPUT_DIR
  ? path.resolve(process.env.CLOUDFLARE_OUTPUT_DIR)
  : path.join(root, 'dist');
async function build() {
  fs.rmSync(output, { recursive: true, force: true });
  fs.mkdirSync(output, { recursive: true });
  for (const file of ['index.html', 'storefront-settings.js', 'support-chat.js', 'support-chat.css', 'shopmore-assistant-avatar.jpg', 'shopmore-assistant-avatar.svg', 'manifest.webmanifest', 'service-worker.js', 'robots.txt', 'privacy.html', 'terms.html', 'shipping.html', 'supplier-application.html', 'seller-dashboard.html', 'supplier-listings.html', 'supplier-orders.html', 'wholesale.html']) fs.copyFileSync(path.join(root, file), path.join(output, file));
  fs.cpSync(path.join(root, 'assets'), path.join(output, 'assets'), { recursive: true });
  // Keep the legacy public logo filename available for clients and build checks.
  fs.copyFileSync(path.join(output, 'assets', 'shop-more-mark.svg'), path.join(output, 'assets', 'shop-more-logo.svg'));
  // Use checked-in PNG files generated from the exact owner-provided logo.
  // No native image conversion is needed during Cloudflare or Android builds.
  const iconFiles = [
    'assets/shop-more-icon-192.png',
    'assets/shop-more-icon-512.png',
    'assets/shop-more-icon-maskable-512.png'
  ];
  const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  for (const icon of iconFiles) {
    const file = path.join(output, icon);
    if (!fs.existsSync(file)) throw new Error('Required official ShopMore icon is missing: ' + icon);
    if (!fs.readFileSync(file).subarray(0, 8).equals(pngSignature)) throw new Error('ShopMore icon is not a valid PNG: ' + icon);
  }

  // Keep Capacitor launcher icons synchronized with the same PWA artwork.
  const androidRes = path.join(root, 'android', 'app', 'src', 'main', 'res');
  if (fs.existsSync(androidRes)) {
    for (const folder of ['mipmap-mdpi', 'mipmap-hdpi', 'mipmap-xhdpi', 'mipmap-xxhdpi', 'mipmap-xxxhdpi']) {
      const dir = path.join(androidRes, folder);
      for (const name of ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png']) {
        fs.rmSync(path.join(dir, name), { force: true });
      }
    }
    const noDensity = path.join(androidRes, 'mipmap-nodpi');
    fs.mkdirSync(noDensity, { recursive: true });
    fs.copyFileSync(path.join(output, 'assets', 'shop-more-icon-512.png'), path.join(noDensity, 'ic_launcher.png'));
    fs.copyFileSync(path.join(output, 'assets', 'shop-more-icon-maskable-512.png'), path.join(noDensity, 'ic_launcher_round.png'));
    fs.copyFileSync(path.join(output, 'assets', 'shop-more-icon-maskable-512.png'), path.join(noDensity, 'ic_launcher_foreground.png'));
    const adaptiveDir = path.join(androidRes, 'mipmap-anydpi-v26');
    fs.mkdirSync(adaptiveDir, { recursive: true });
    const adaptive = '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android"><background android:drawable="@color/ic_launcher_background"/><foreground android:drawable="@mipmap/ic_launcher_foreground"/></adaptive-icon>';
    fs.writeFileSync(path.join(adaptiveDir, 'ic_launcher.xml'), adaptive);
    fs.writeFileSync(path.join(adaptiveDir, 'ic_launcher_round.xml'), adaptive);
    const valuesDir = path.join(androidRes, 'values');
    fs.mkdirSync(valuesDir, { recursive: true });
    fs.writeFileSync(path.join(valuesDir, 'ic_launcher_background.xml'), '<resources><color name="ic_launcher_background">#FFFFFF</color></resources>');
  }
  // Guard all public files referenced by the storefront so they are present in the Worker asset bundle.
  for (const required of ['index.html', 'storefront-settings.js', 'support-chat.js', 'support-chat.css', 'manifest.webmanifest', 'service-worker.js', 'robots.txt', 'privacy.html', 'terms.html', 'shipping.html', 'supplier-application.html', 'seller-dashboard.html', 'supplier-listings.html', 'wholesale.html', 'assets/premium.css', 'assets/product-detail.css', 'assets/promotions-showcase.css', 'assets/promotion-countdown.js', 'assets/promotions-showcase.js', 'assets/promotion-popup.js', 'assets/flash-text-overlay.js', 'assets/shop-more-mark.svg', 'assets/shop-more-logo.svg', 'assets/shop-more-icon-192.png', 'assets/shop-more-icon-512.png', 'assets/shop-more-icon-maskable-512.png']) {
    if (!fs.existsSync(path.join(output, required))) throw new Error('Required public storefront asset missing from Cloudflare output: ' + required);
  }
  for (const forbidden of ['admin.html', '.env', '.env.example', 'server.js']) if (fs.existsSync(path.join(output, forbidden))) throw new Error('Private file leaked into Cloudflare output: ' + forbidden);
  for (const required of ['shopmore-assistant-avatar.jpg', 'shopmore-assistant-avatar.svg', 'manifest.webmanifest', 'service-worker.js', 'assets/shop-more-mark.svg', 'assets/shop-more-icon-192.png', 'assets/shop-more-icon-512.png', 'assets/shop-more-icon-maskable-512.png']) if (!fs.existsSync(path.join(output, required))) throw new Error('Required PWA install asset missing: ' + required);
  console.log('Cloudflare storefront built with ShopMore gold/teal logo icons.');
}
build().catch(error => { console.error(error); process.exitCode = 1; });
