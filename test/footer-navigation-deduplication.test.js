const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('footer keeps the compact brand, location and trust layout without duplicate navigation links', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const start = html.indexOf('<footer class="lux-footer">');
  const end = html.indexOf('</footer>', start);
  assert.ok(start >= 0 && end > start, 'ShopMore footer should exist');
  const footer = html.slice(start, end);
  for (const selector of ['class="footer-brand"', 'class="footer-visit-column"', 'class="footer-address-link"', 'class="footer-location-link"', 'class="footer-security-line"', 'class="footer-flutterwave-line"']) assert.ok(footer.includes(selector), selector + ' should remain');
  assert.ok(footer.includes('Online store serving customers across Nigeria.'));
  assert.ok(footer.includes('Shop 20, Egbu/Naze Road'));
  assert.ok(!footer.includes('Returns &amp; refunds'));
  assert.ok(!footer.includes('My account') && !footer.includes('>Help</h4>'));
  const drawerStart = html.indexOf('<nav class="lux-menu-links">');
  const drawerEnd = html.indexOf('</nav>', drawerStart);
  assert.ok(html.slice(drawerStart, drawerEnd).includes('href="/shipping"'), 'Shipping Information remains accessible from the main menu');
});

