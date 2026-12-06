const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('customer account overview keeps the saved avatar clean without a pencil overlay', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(html.includes('shopmore-profile-hero'));
  assert.ok(html.includes('<h1>Profile</h1>'));
  assert.ok(html.includes('prof.avatar_url||""'));
  assert.ok(html.includes('esc(fullName||firstName)'));
  assert.ok(html.includes('🇳🇬</span> NG'));
  assert.ok(html.includes('aria-label="Edit account details"'));
  assert.ok(html.includes('shopmore-customer-profile-header-v1'));
  assert.equal(html.includes('class="shopmore-profile-edit"'), false);
  assert.equal(html.includes('#app .shopmore-profile-edit{'), false);
  assert.ok(html.includes('shopmore-profile-avatar-link'));
});

test('Android account menu wraps into visible cards instead of a clipped horizontal strip', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'assets', 'premium.css'), 'utf8');
  assert.ok(css.includes('grid-template-columns:repeat(2,minmax(0,1fr))!important'));
  assert.ok(css.includes('overflow:visible!important'));
  assert.ok(css.includes('min-height:0!important'));
});
