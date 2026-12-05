const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const popup = fs.readFileSync(path.resolve(__dirname, '..', 'assets', 'promotion-popup.js'), 'utf8');
const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');

test('ShopMore promotional popup uses the premium dark Flash Sale treatment', () => {
  assert.match(popup, /background:#111f19/);
  assert.match(popup, /color:#ff5965/);
  assert.match(popup, /background:#16835d/);
  assert.match(popup, /FLASH SALE/);
  assert.match(popup, /Shop Flash Deals/);
});

test('Flash Sale popup countdown is shown only when an actual end time is configured', () => {
  assert.match(popup, /Date\.parse\(s\.popup_ends_at\|\|''\)/);
  assert.match(popup, /Number\.isFinite\(endAt\)&&endAt>Date\.now\(\)/);
  assert.match(popup, /setInterval\(updateCountdown,1000\)/);
  assert.match(popup, /clearInterval\(countdownInterval\)/);
});

test('homepage loads the updated promotional popup asset version', () => {
  assert.match(html, /promotion-popup\.js\?v=20261205-premium-flash-sale/);
});
