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
  for (const label of ['aria-label="Shop"', 'aria-label="Company"', 'All Products', 'Deals &amp; Offers', 'Track Order', 'About Us', 'Our Policies', 'Customer Support', 'Terms &amp; Services', 'More', 'Help', 'footer-security-line', 'footer-flutterwave-line']) assert.ok(footer.includes(label), label + ' should remain');
  assert.ok(!footer.includes('footer-visit-column') && !footer.includes('footer-address-link'), 'old visit-address block should not return');
  assert.ok(!footer.includes('Returns &amp; refunds') && !footer.includes('My account'));
  const drawerStart = html.indexOf('<nav class="lux-menu-links">');
  const drawerEnd = html.indexOf('</nav>', drawerStart);
  assert.ok(html.slice(drawerStart, drawerEnd).includes('href="/shipping"'), 'Shipping Information remains accessible from the main menu');
});

