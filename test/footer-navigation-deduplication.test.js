const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('footer lists each policy and contact destination only once', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const start = html.indexOf('<footer class="lux-footer">');
  const end = html.indexOf('</footer>', start);
  assert.ok(start >= 0 && end > start, 'ShopMore footer should exist');
  const footer = html.slice(start, end);
  for (const [href, label] of [
    ['/shipping', 'Shipping information'],
    ['#/returns', 'Returns & refunds'],
    ['/privacy', 'Privacy policy'],
    ['/terms', 'Terms of service'],
    ['#/contact', 'Contact us']
  ]) {
    const count = (footer.match(new RegExp('href="' + href.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"', 'g')) || []).length;
    assert.equal(count, 1, label + ' should appear exactly once in the footer');
  }
  assert.match(footer, /Online store serving customers across Nigeria\./);
  assert.match(footer, /Shop 20, Egbu\/Naze Road/);
  assert.match(footer, /Track an order/);
  assert.match(footer, /My account/);
});
