const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('newsletter signup uses insert-only permissions and never exposes raw database errors', () => {
  const endpoint = fs.readFileSync(path.join(__dirname, '..', 'api', 'newsletter.js'), 'utf8');
  assert.match(endpoint, /Prefer:'return=minimal'/);
  assert.doesNotMatch(endpoint, /resolution=merge-duplicates/);
  assert.match(endpoint, /if\(r\.status===409\)return json\(res,200,\{ok:true,alreadySubscribed:true\}\)/);
  assert.match(endpoint, /Newsletter signup is temporarily unavailable\. Please try again later\./);
  assert.doesNotMatch(endpoint, /raw\.slice\(0,300\)/);
});
