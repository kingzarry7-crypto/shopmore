const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('customer account overview has a compact profile header with the saved avatar and editable details link', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /shopmore-profile-hero/);
  assert.match(html, /<h1>Profile<\/h1>/);
  assert.match(html, /prof\.avatar_url\|\|""/);
  assert.match(html, /esc\(fullName\|\|firstName\)/);
  assert.match(html, /🇳🇬<\/span> NG/);
  assert.match(html, /href="#\/account\/details" aria-label="Edit account details"/);
  assert.match(html, /shopmore-customer-profile-header-v1/);
  assert.match(html, /shopmore-profile-edit[^>]*aria-hidden="true"><svg/);
  assert.match(html, /shopmore-profile-edit svg\{width:17px;height:17px;fill:none;stroke:currentColor/);
  assert.match(html, /@media\(max-width:767px\)[\s\S]*?shopmore-profile-avatar-link/);
});
