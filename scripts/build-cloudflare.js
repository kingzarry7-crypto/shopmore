const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const output = path.join(root, 'dist');
const publicFiles = ['index.html', 'seller.html', 'storefront-settings.js'];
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

console.log('Cloudflare storefront built in dist/ (public storefront and assets only).');
