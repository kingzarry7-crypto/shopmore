const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('customer auth initialization failures are shown in the login modal', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /authInitError=/);
  assert.match(html, /Sign-in service unavailable:/);
  assert.match(html, /Connecting securely to sign-in/);
});

test('admin product editor accepts multiple photos and stores a bounded gallery', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  const api = fs.readFileSync(path.join(__dirname, '..', 'api', 'admin', 'products.js'), 'utf8');
  assert.match(html, /name="images" type="file" accept="image\/\*" multiple/);
  assert.match(html, /Choose no more than 12 product photos/);
  assert.match(html, /payload\.images=images/);
  assert.match(api, /images:Array\.isArray\(b\.images\).*slice\(0,12\)/);
});

test('storefront loads product galleries and changes the selected main image', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const api = fs.readFileSync(path.join(__dirname, '..', 'api', 'products.js'), 'utf8');
  assert.match(api, /image_url,images,stock/);
  assert.match(html, /thumbsForCurrentProduct/);
  assert.match(html, /data-thumb/);
});


test('phone signup does not display an example number beneath the phone field', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /<label>Phone number<\\/label>/);
  assert.match(html, /id="auth-phone" inputmode="tel" autocomplete="tel"/);
  assert.doesNotMatch(html, /Use your phone number without the leading 0, for example/);
});
