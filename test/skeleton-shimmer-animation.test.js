const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const premiumCss = fs.readFileSync(path.join(__dirname, '../assets/premium.css'), 'utf8');

test('shared skeleton placeholders use a visible continuous shimmer animation', () => {
  assert.match(premiumCss, /\.shopmore-skeleton-block::after[^{]*\{[^}]*animation:\s*shopmoreSkeletonSweep\s+1\.4s\s+cubic-bezier\([^;]+infinite/i);
  assert.match(premiumCss, /\.shopmore-product-skeleton span::after[^{]*\{[^}]*animation:\s*shopmoreSkeletonSweep/i);
  assert.match(premiumCss, /@keyframes shopmoreSkeletonSweep\s*\{[\s\S]*?100%\s*\{[^}]*transform:\s*translateX\(\s*110%\s*\)/i);
});

test('navigation and product-list skeletons use a smooth visible sweep with staggered card timing', () => {
  assert.match(premiumCss, /--shopmore-skeleton-duration:\s*1\.25s/);
  assert.match(premiumCss, /#app \.shopmore-skeleton-card:nth-child\(2\) \.shopmore-skeleton-block::after,\s*#app \.shopmore-product-skeleton:nth-child\(2\) span::after\s*\{[^}]*animation-delay:\s*\.18s/i);
  assert.match(premiumCss, /shopmoreSkeletonSweep[^{]*\{[\s\S]*?100%\s*\{[^}]*transform:\s*translateX\(\s*110%\s*\)/i);
  assert.match(premiumCss, /linear-gradient\(105deg,transparent 0%,rgba\(255,255,255,\.12\) 28%,rgba\(255,255,255,\.9\) 48%/i);
});

test('reduced-motion users get a calm static skeleton instead of a moving shimmer', () => {
  assert.match(premiumCss, /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*?\.shopmore-skeleton-block::after[^{]*\{[^}]*animation:\s*none/i);
});
