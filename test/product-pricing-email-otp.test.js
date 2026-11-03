const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const html = fs.readFileSync(require.resolve('../index.html'), 'utf8');
test('product cards and detail show current price and a crossed-out higher old price', () => {
  assert.match(html, /Number\(p\.oldPrice\)>Number\(p\.price\)/);
  assert.match(html, /text-decoration:line-through;color:var\(--muted\)/);
  assert.match(html, /money\(p\.price\)/);
});
test('email signup verification accepts exactly the eight digits sent by email', () => {
  assert.match(html, /id=\\?"auth-email-code\\?" inputmode=\\?"numeric\\?" pattern=\\?"\[0-9\]\{8\}\\?" maxlength=\\?"8\\?"/);
  assert.match(html, /!\/\^\\d\{8\}\$\/\.test\(code\).*8-digit email code/);
});
test('email password reset verification accepts exactly eight digits', () => {
  assert.match(html, /id=\\?"forgot-code\\?" inputmode=\\?"numeric\\?" pattern=\\?"\[0-9\]\{8\}\\?" maxlength=\\?"8\\?"/);
  assert.match(html, /!\/\^\\d\{8\}\$\/\.test\(code\).*8-digit password reset code/);
});
