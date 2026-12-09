const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('footer has the simplified Company and order-tracking layout', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const start = html.indexOf('<footer class="lux-footer">');
  const end = html.indexOf('</footer>', start);
  assert.ok(start >= 0 && end > start, 'ShopMore footer should exist');
  const footer = html.slice(start, end);
  for (const [href, label] of [['/shipping', 'Shipping information'], ['/privacy', 'Privacy policy'], ['/terms', 'Terms of service'], ['#/contact', 'Contact us']]) {
    assert.equal(footer.split('href="' + href + '"').length - 1, 1, label + ' should appear exactly once in the footer');
  }
  assert.equal((footer.match(/Track your order/g) || []).length, 1, 'order tracking should appear once in Company');
  assert.ok(!footer.includes('Returns &amp; refunds'), 'returns policy should not be a separate footer destination');
  assert.ok(!footer.includes('My account') && !footer.includes('>Help</h4>'), 'Help and My Account should be removed from the footer');
  assert.ok(footer.includes('Online store serving customers across Nigeria.'));
  assert.ok(footer.includes('Shop 20, Egbu/Naze Road'));
  assert.ok(footer.includes('Track your order'));
  assert.ok(!footer.includes('Returns &amp; refunds') && !footer.includes('My account') && !footer.includes('>Help</h4>'));
});
