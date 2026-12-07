'use strict';

const fs = require('node:fs');
const test = require('node:test');
const assert = require('node:assert/strict');

test('checkout accepts ordinary valid email addresses and rejects malformed addresses', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  const start = html.indexOf('if(email&&!/');
  assert.notEqual(start, -1, 'checkout email validation must exist');
  const patternStart = start + 'if(email&&!/'.length;
  const patternEnd = html.indexOf('/.test(email)', patternStart);
  assert.notEqual(patternEnd, -1, 'checkout email regex must be complete');
  const sourcePattern = html.slice(patternStart, patternEnd);
  assert.equal(sourcePattern, String.raw`^[^\s@]+@[^\s@]+\.[^\s@]+$`);
  const emailPattern = new RegExp(sourcePattern);
  for (const email of ['customer@example.com', 'name.surname+shop@gmail.com', 'buyer@shopmore.best']) {
    assert.equal(emailPattern.test(email), true, email + ' should be accepted');
  }
  for (const email of ['customer', 'customer@', '@example.com', 'customer@example']) {
    assert.equal(emailPattern.test(email), false, email + ' should be rejected');
  }
});
