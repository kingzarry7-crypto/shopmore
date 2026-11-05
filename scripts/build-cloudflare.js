const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const output = path.join(root, 'dist');
const publicFiles = ['index.html', 'storefront-settings.js', 'manifest.webmanifest', 'service-worker.js'];
const publicDirectories = ['assets'];

fs.rmSync(output, { recursive: true, force: true });
fs.mkdirSync(output, { recursive: true });

for (const file of publicFiles) {
  fs.copyFileSync(path.join(root, file), path.join(output, file));
}

for (const directory of publicDirectories) {
  fs.cpSync(path.join(root, directory), path.join(output, directory), { recursive: true });
}

for (const forbidden of ['admin.html', '.env', '.env.example', 'server.js']) {
  if (fs.existsSync(path.join(output, forbidden))) {
    throw new Error('Private file leaked into Cloudflare output: ' + forbidden);
  }
}

for (const required of ['manifest.webmanifest', 'service-worker.js', 'assets/shop-more-icon-192.png', 'assets/shop-more-icon-512.png']) {
  if (!fs.existsSync(path.join(output, required))) {
    throw new Error('Required PWA install asset missing from Cloudflare output: ' + required);
  }
}

console.log('Cloudflare storefront built in dist/ (public storefront, PWA manifest, service worker and assets).');
