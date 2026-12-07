'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

function read(file) {
  return fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
}

test('customer-facing order emails link only to ShopMore and the exact order', () => {
  const notifications = read('api/_order-notifications.js');
  assert.equal((notifications.match(/actionUrl: 'https:\/\/shopmore\.best\/#\/order\/' \+ encodeURIComponent\(order\.id\)/g) || []).length, 3);
  assert.doesNotMatch(notifications, /process\.env\.SITE_URL|workers\.dev|railway\.app/i);
  assert.equal((notifications.match(/actionUrl: 'https:\/\/shopmore\.best\/#\/account'/g) || []).length, 3);
});

test('Flutterwave customer checkout returns to the ShopMore custom domain', () => {
  const create = read('api/flutterwave/create.js');
  assert.match(create, /const origin='https:\/\/shopmore\.best'/);
  assert.match(create, /redirect_url:origin\+'\/?payment=return'/);
  assert.doesNotMatch(create, /req\.headers\.host|process\.env\.SITE_URL|workers\.dev|railway\.app/i);
});

test('public frontend configuration and supplier payment callbacks use ShopMore domain', () => {
  assert.match(read('api/config.js'), /siteUrl:'https:\/\/shopmore\.best'/);
  assert.match(read('api/supplier/subscription.js'), /const origin = 'https:\/\/shopmore\.best'/);
  assert.match(read('api/supplier/subscription.js'), /redirect_url: origin \+ '\/seller-dashboard\.html'/);
  assert.match(read('api/security/login-alert.js'), /const site = 'https:\/\/shopmore\.best'/);
});

test('deployment instructions use the ShopMore domain for Flutterwave webhook callbacks', () => {
  const readme = read('README.md');
  assert.match(readme, /https:\/\/shopmore\.best\/api\/flutterwave\/webhook/);
  assert.match(readme, /Never use a `workers\.dev` hostname/i);
  assert.doesNotMatch(readme, /YOUR-CLOUDFLARE-DOMAIN|YOUR-DOMAIN/i);
});
