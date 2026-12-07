const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('referral welcome animation and opening gift-box reward burst respect reduced motion', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  const css = fs.readFileSync('assets/premium.css', 'utf8');
  assert.match(html, /class="shopmore-referral-celebration" role="img" aria-label="Celebration">🎉/);
  assert.match(css, /\.shopmore-referral-celebration\s*\{[\s\S]*font-size:42px/);
  assert.match(css, /@keyframes shopmoreReferralPop/);
  assert.match(css, /@keyframes shopmoreReferralWiggle/);
  assert.match(css, /@media\s*\(prefers-reduced-motion:reduce\)[\s\S]*\.shopmore-referral-celebration\{animation:none/);
  assert.match(html, /class="sm-referral-hero-gift"[\s\S]*class="sm-referral-gift-lid"/);
  assert.match(html, /class="sm-referral-gift-spark sm-referral-spark-one"/);
  assert.match(css, /@keyframes smReferralGiftLidOpenClose/);
  assert.match(css, /@keyframes smReferralGiftSparkBurst/);
  assert.match(css, /prefers-reduced-motion:reduce[\s\S]*sm-referral-gift-lid/);
  assert.match(html, /\\/assets\\/premium\\.css\\?v=20261207-referral-detail-social-icons-v1/);
});
