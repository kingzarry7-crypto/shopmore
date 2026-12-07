const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('customer account uses the new cover banner and clean avatar without a camera overlay', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(html.includes('sm-account-profile'));
  assert.ok(html.includes('sm-account-cover-image'));
  assert.ok(html.includes('prof.cover_url'));
  assert.ok(html.includes('prof.avatar_url'));
  assert.ok(html.includes('esc(fullName||firstName)'));
  assert.ok(html.includes('🇳🇬 Nigeria'));
  assert.ok(html.includes('sm-account-cover-action'));
  assert.ok(html.includes('sm-account-seller-badge'));
  assert.ok(html.includes('background:#dcfce7;color:#08743b'));
  assert.equal(html.includes('aria-label="Change profile photo"'), false);
  assert.equal(html.includes('shopmore-profile-hero" aria-label="Customer profile"'), false);
});

test('Android account menu wraps into visible cards instead of a clipped horizontal strip', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'assets', 'premium.css'), 'utf8');
  assert.ok(css.includes('grid-template-columns:repeat(2,minmax(0,1fr))!important'));
  assert.ok(css.includes('overflow:visible!important'));
  assert.ok(css.includes('min-height:0!important'));
});
