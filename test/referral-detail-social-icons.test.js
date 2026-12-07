const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '..', 'assets', 'premium.css'), 'utf8');

test('referral detail route accepts the referral id from the recent referrals link', () => {
  assert.match(html, /href="#\\/account\\/referrals\\/'+encodeURIComponent\\(item\\.id\\)/);
  assert.match(html, /parts\\[1\\]==="referrals"&&parts\\[2\\]/);
  assert.match(html, /route:"referral-detail",referralId:safeDecodeRoutePart\\(parts\\[2\\]\\)/);
});

test('referral detail renders the returned detail record or matching list record', () => {
  assert.match(html, /data&&data\\.referral\\?data\\.referral:/);
  assert.match(html, /data\\.referrals\\.find\\(function\\(entry\\)\\{return String\\(entry\\.id\\)===String\\(referralId\\)\\}\\)/);
});

test('referral social links use clear SVG icons including WhatsApp', () => {
  assert.match(html, /class="whatsapp" aria-hidden="true"><svg/);
  assert.match(html, /class="telegram" aria-hidden="true"><svg/);
  assert.match(html, /class="facebook" aria-hidden="true"><svg/);
  assert.match(html, /class="x-social" aria-hidden="true"><svg/);
  assert.match(css, /sm-referral-social-grid> a>span svg/);
  assert.match(css, /sm-referral-social-grid \.whatsapp\\{background:#20b86b!important/);
});

test('referral social icons have a compact responsive five-column layout', () => {
  assert.match(css, /sm-referral-social-grid\\{grid-template-columns:repeat\\(5,minmax\\(0,1fr\\)\\)/);
  assert.match(css, /@media\\(max-width:480px\\).*sm-referral-social-grid/s);
});
