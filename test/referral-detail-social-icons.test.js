const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const html = fs.readFileSync('index.html', 'utf8');
const css = fs.readFileSync('assets/premium.css', 'utf8');

test('referral detail route accepts the referral id from the recent referrals link', () => {
  assert.ok(html.includes('href="#/account/referrals/'));
  assert.ok(html.includes('clean[1]==="referrals"&&clean[2]'));
  assert.ok(html.includes('route:"referral-detail",referralId:safeDecodeRoutePart(clean[2])'));
});

test('referral detail renders the returned detail record or matching list record', () => {
  assert.ok(html.includes('data.referral'));
  assert.ok(html.includes('data.referrals.find(function(entry)'));
  assert.ok(html.includes('String(entry.id)===String(referralId)'));
});

test('referral social links use clear SVG icons including WhatsApp', () => {
  assert.ok(html.includes('class="whatsapp" aria-hidden="true"><svg'));
  assert.ok(html.includes('class="telegram" aria-hidden="true"><svg'));
  assert.ok(html.includes('class="facebook" aria-hidden="true"><svg'));
  assert.ok(html.includes('class="x-social" aria-hidden="true"><svg'));
  assert.ok(css.includes('sm-referral-social-grid> a>span svg'));
  assert.ok(css.includes('sm-referral-social-grid .whatsapp{background:#20b86b!important'));
});

test('referral social icons have a compact responsive five-column layout', () => {
  assert.ok(css.includes('sm-referral-social-grid{grid-template-columns:repeat(5,minmax(0,1fr))'));
  assert.match(css, /@media\s*\(max-width:480px\)[\s\S]*sm-referral-social-grid/);
});


test('recent referral detail retries against the referrer-scoped list when detail lookup fails',()=>{
  const detailStart=html.indexOf('async function referralDetailsPage(referralId)');
  const detailEnd=html.indexOf('function accountSectionPage(',detailStart);
  const detail=html.slice(detailStart,detailEnd);
  assert.match(detail,/api\("\/api\/referrals\?referralId="/);
  assert.match(detail,/if\(!item\)[\s\S]*?api\("\/api\/referrals"/);
  assert.match(detail,/entry\.id\)===String\(referralId\)/);
});

test('different referral IDs receive distinct navigation render keys and a loading state',()=>{
  assert.ok(html.includes('route.route==="referral-detail"?":"+route.referralId'));
  assert.match(html,/"referral-detail":"Loading referral details…"/);
});
