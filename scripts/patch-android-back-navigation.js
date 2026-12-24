'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const javaRoot = path.join(root, 'android', 'app', 'src', 'main', 'java');
if (!fs.existsSync(javaRoot)) throw new Error('Android project is missing. Run npx cap add android first.');
function findMainActivity(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) { const found = findMainActivity(full); if (found) return found; }
    else if (entry.name === 'MainActivity.java') return full;
  }
  return null;
}
const file = findMainActivity(javaRoot);
if (!file) throw new Error('Capacitor MainActivity.java was not found.');
let source = fs.readFileSync(file, 'utf8');
if (source.includes('ShopMore Android hardware back navigation')) {
  console.log('ShopMore Android back navigation is already installed.');
  process.exit(0);
}
if (!/extends\\s+BridgeActivity/.test(source)) throw new Error('MainActivity does not extend Capacitor BridgeActivity; refusing to patch an unknown activity.');
const method = `
    // ShopMore Android hardware back navigation
    @Override
    public void onBackPressed() {
        if (bridge == null || bridge.getWebView() == null) {
            super.onBackPressed();
            return;
        }
        bridge.getWebView().evaluateJavascript(
            "(function(){try{return window.__shopMoreHandleAndroidBack ? window.__shopMoreHandleAndroidBack() : false;}catch(e){return false;}})()",
            value -> {
                if (!"true".equals(value)) {
                    runOnUiThread(() -> MainActivity.super.onBackPressed());
                }
            }
        );
    }
`;
source = source.replace(/\\n?\\}\\s*$/, '\\n' + method + '}\\n');
fs.writeFileSync(file, source);
console.log('Installed ShopMore Android hardware back navigation in ' + path.relative(root, file));
