const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('email signup clearly tells users to check Spam or Junk for the verification code', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  assert.match(html, /After signing up, check your inbox for your 8-digit code\. If you do not see it, check your Spam or Junk folder/);
  assert.match(html, /check your Spam or Junk folder \(and Promotions, if available\)\. Use the newest code/);
  assert.match(html, /If you do not see it, check your Spam or Junk folder/);
});
