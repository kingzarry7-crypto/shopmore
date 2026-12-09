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
  assert.match(footer, /Online store serving customers across Nigeria\\./);
  assert.match(footer, /Shop 20, Egbu\\/Naze Road/);
  assert.match(footer, /Track your order/);
  assert.doesNotMatch(footer, /Returns &amp; refunds|My account|>Help<\\/h4>/);
});
