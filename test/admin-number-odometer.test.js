const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('admin KPI and visitor analytics metrics use rolling odometer digits', () => {
  const admin = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.match(admin, /function animateAdminOdometer\(/);
  assert.match(admin, /class="odometer-digit"/);
  assert.match(admin, /\.stat\s+b/);
  assert.match(admin, /ga4Number\(n\)/);
  assert.match(admin, /prefers-reduced-motion/);
});
