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
  for (const file of ['index.html', 'storefront-settings.js', 'support-chat.js', 'support-chat.css', 'shopmore-assistant-avatar.jpg', 'shopmore-assistant-avatar.svg', 'manifest.webmanifest', 'service-worker.js', 'robots.txt', 'privacy.html', 'terms.html', 'shipping.html', 'supplier-application.html', 'seller-dashboard.html', 'supplier-listings.html', 'supplier-orders.html', 'wholesale.html']) fs.copyFileSync(path.join(root, file), path.join(output, file));
  fs.cpSync(path.join(root, 'assets'), path.join(output, 'assets'), { recursive: true });
  // Keep the legacy public logo filename available for clients and build checks.
  fs.copyFileSync(path.join(output, 'assets', 'shop-more-mark.svg'), path.join(output, 'assets', 'shop-more-logo.svg'));
  const logoPath = path.join(root, 'assets', 'shop-more-logo-source.jpg');
  if (!fs.existsSync(logoPath)) throw new Error('Exact owner-provided ShopMore logo source is missing.');
  for (const size of [192, 512]) {
    await sharp(logoPath).resize(size, size, { fit: 'contain', background: '#ffffff' })
      .png().toFile(path.join(output, 'assets', 'shop-more-icon-' + size + '.png'));
  }
  const maskableLogo = await sharp(logoPath).resize(410, 410, { fit: 'contain', background: '#ffffff' })
    .png().toBuffer();
  await sharp({ create: { width: 512, height: 512, channels: 3, background: '#ffffff' } })
    .composite([{ input: maskableLogo, left: 51, top: 51 }])
    .png().toFile(path.join(output, 'assets', 'shop-more-icon-maskable-512.png'));
  // Capacitor creates the Android project on first preparation. If it exists,
  // keep its launcher resources synchronized with the same owner-supplied artwork.
  const androidRes = path.join(root, 'android', 'app', 'src', 'main', 'res');
  if (fs.existsSync(androidRes)) {
    for (const [folder, size] of [['mipmap-mdpi', 48], ['mipmap-hdpi', 72], ['mipmap-xhdpi', 96], ['mipmap-xxhdpi', 144], ['mipmap-xxxhdpi', 192]]) {
      const dir = path.join(androidRes, folder);
      fs.mkdirSync(dir, { recursive: true });
      await sharp(logoPath).resize(size, size, { fit: 'contain', background: '#ffffff' }).png().toFile(path.join(dir, 'ic_launcher.png'));
      await sharp(logoPath).resize(size, size, { fit: 'contain', background: '#ffffff' }).png().toFile(path.join(dir, 'ic_launcher_round.png'));
    }
    const anydpi = path.join(androidRes, 'mipmap-anydpi-v26');
    fs.mkdirSync(anydpi, { recursive: true });
    const foreground = await sharp(logoPath).resize(300, 300, { fit: 'contain', background: '#ffffff' })
      .png().toBuffer();
    await sharp({ create: { width: 432, height: 432, channels: 3, background: '#ffffff' } })
      .composite([{ input: foreground, left: 66, top: 66 }])
      .png().toFile(path.join(androidRes, 'mipmap-xxxhdpi', 'ic_launcher_foreground.png'));
    const adaptive = '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android"><background android:drawable="@color/ic_launcher_background"/><foreground android:drawable="@mipmap/ic_launcher_foreground"/></adaptive-icon>';
    fs.writeFileSync(path.join(anydpi, 'ic_launcher.xml'), adaptive);
    fs.writeFileSync(path.join(anydpi, 'ic_launcher_round.xml'), adaptive);
    const values = path.join(androidRes, 'values');
    fs.mkdirSync(values, { recursive: true });
    fs.writeFileSync(path.join(values, 'ic_launcher_background.xml'), '<resources><color name="ic_launcher_background">#FFFFFF</color></resources>');
  }
  // Guard all public files referenced by the storefront so they are present in the Worker asset bundle.
  for (const required of ['index.html', 'storefront-settings.js', 'support-chat.js', 'support-chat.css', 'manifest.webmanifest', 'service-worker.js', 'robots.txt', 'privacy.html', 'terms.html', 'shipping.html', 'supplier-application.html', 'seller-dashboard.html', 'supplier-listings.html', 'wholesale.html', 'assets/premium.css', 'assets/product-detail.css', 'assets/promotions-showcase.css', 'assets/promotion-countdown.js', 'assets/promotions-showcase.js', 'assets/promotion-popup.js', 'assets/flash-text-overlay.js', 'assets/shop-more-mark.svg', 'assets/shop-more-logo.svg', 'assets/shop-more-logo-source.jpg']) {
    if (!fs.existsSync(path.join(output, required))) throw new Error('Required public storefront asset missing from Cloudflare output: ' + required);
  }
  for (const forbidden of ['admin.html', '.env', '.env.example', 'server.js']) if (fs.existsSync(path.join(output, forbidden))) throw new Error('Private file leaked into Cloudflare output: ' + forbidden);
  for (const required of ['shopmore-assistant-avatar.jpg', 'shopmore-assistant-avatar.svg', 'manifest.webmanifest', 'service-worker.js', 'assets/shop-more-mark.svg', 'assets/shop-more-icon-192.png', 'assets/shop-more-icon-512.png', 'assets/shop-more-icon-maskable-512.png']) if (!fs.existsSync(path.join(output, required))) throw new Error('Required PWA install asset missing: ' + required);
  console.log('Cloudflare storefront built with ShopMore gold/teal logo icons.');
}
build().catch(error => { console.error(error); process.exitCode = 1; });
