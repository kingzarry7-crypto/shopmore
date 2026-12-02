const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('checkout and payment information use the real OPay and PalmPay logo assets', () => {
  const html = read('index.html');
  for (const provider of ['opay', 'palmpay']) {
    assert.ok(fs.existsSync(path.join(__dirname, '..', 'assets', provider + '-logo.svg')));
    assert.match(html, new RegExp('/assets/' + provider + '-logo\\.svg'));
  }
  assert.match(read('assets/opay-logo.svg'), /#1DCF9F/i);
  assert.match(read('assets/palmpay-logo.svg'), /data:image\/png;base64,/);
});
