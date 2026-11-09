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
  for (const file of ['index.html', 'storefront-settings.js', 'support-chat.js', 'support-chat.css', 'shopmore-assistant-avatar.jpg', 'manifest.webmanifest', 'service-worker.js']) fs.copyFileSync(path.join(root, file), path.join(output, file));
  // Copy the public asset tree, then explicitly materialize the storefront's
  // critical CSS/logo files. This avoids relying on directory-copy behavior
  // for assets that are required by the Worker bundle and its build checks.
  const sourceAssets = path.join(root, 'assets');
  const outputAssets = path.join(output, 'assets');
  fs.mkdirSync(outputAssets, { recursive: true });
  fs.cpSync(sourceAssets, outputAssets, { recursive: true, force: true });

  function copyPublicAsset(relativePath) {
    const source = path.join(root, relativePath);
    const destination = path.join(output, relativePath);
    if (!fs.existsSync(source) || !fs.statSync(source).isFile()) {
      throw new Error('Source storefront asset missing: ' + relativePath);
    }
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(source, destination);
    if (!fs.existsSync(destination) || fs.statSync(destination).size !== fs.statSync(source).size) {
      throw new Error('Storefront asset copy failed: ' + relativePath);
    }
  }

  // Explicitly copy critical assets used by the storefront and asserted by CI.
  for (const asset of [
    'assets/premium.css',
    'assets/product-detail.css',
    'assets/promotions-showcase.css',
    'assets/promotion-countdown.js',
    'assets/promotions-showcase.js',
    'assets/promotion-popup.js',
    'assets/shop-more-mark.svg'
  ]) copyPublicAsset(asset);

  // Keep the legacy public logo filename available for clients and build checks.
  copyPublicAsset('assets/shop-more-mark.svg');
  fs.copyFileSync(path.join(outputAssets, 'shop-more-mark.svg'), path.join(outputAssets, 'shop-more-logo.svg'));
  const logo = fs.readFileSync(path.join(root, 'assets', 'shop-more-mark.svg'));
  for (const size of [192, 512]) await sharp(logo, { density: 192 }).resize(size, size, { fit: 'contain' }).flatten({ background: '#050505' }).png().toFile(path.join(output, 'assets', 'shop-more-icon-' + size + '.png'));
  // Guard all public files referenced by the storefront so they are present in the Worker asset bundle.
  for (const required of ['index.html', 'storefront-settings.js', 'support-chat.js', 'support-chat.css', 'manifest.webmanifest', 'service-worker.js', 'assets/premium.css', 'assets/product-detail.css', 'assets/promotions-showcase.css', 'assets/promotion-countdown.js', 'assets/promotions-showcase.js', 'assets/promotion-popup.js', 'assets/shop-more-mark.svg', 'assets/shop-more-logo.svg']) {
    if (!fs.existsSync(path.join(output, required))) throw new Error('Required public storefront asset missing from Cloudflare output: ' + required);
  }
  for (const forbidden of ['admin.html', '.env', '.env.example', 'server.js']) if (fs.existsSync(path.join(output, forbidden))) throw new Error('Private file leaked into Cloudflare output: ' + forbidden);
  for (const required of ['shopmore-assistant-avatar.jpg', 'manifest.webmanifest', 'service-worker.js', 'assets/shop-more-mark.svg', 'assets/shop-more-icon-192.png', 'assets/shop-more-icon-512.png']) if (!fs.existsSync(path.join(output, required))) throw new Error('Required PWA install asset missing: ' + required);
  console.log('Cloudflare storefront built with ShopMore gold/teal logo icons.');
}
build().catch(error => { console.error(error); process.exitCode = 1; });
