const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const page = fs.readFileSync(path.join(__dirname, '..', 'assets', 'flash-sale-page.js'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '..', 'assets', 'flash-sale-page.css'), 'utf8');

test('dedicated Flash Sale uses the limited-time black and gold hero with a live campaign countdown', () => {
  assert.match(page, /sm-fsale-hero-premium/);
  assert.match(page, /LIMITED TIME OFFER/);
  assert.match(page, /FLASH <em>SALE<\/em>/);
  assert.match(page, /data-fsale-countdown=/);
  assert.match(page, /Sale ends in/);
  assert.match(page, /active deals/);
});

test('hero carousel cycles through active deal product images with working previous and next controls', () => {
  assert.match(page, /deals\.slice\(0,6\)\.map/);
  assert.match(page, /data-fsale-hero-slide/);
  assert.match(page, /data-fsale-hero-prev/);
  assert.match(page, /data-fsale-hero-next/);
  assert.match(page, /showHeroSlide\(heroIndex-1\)/);
  assert.match(page, /showHeroSlide\(heroIndex\+1\)/);
  assert.match(page, /heroIndex=\(next\+heroSlides\.length\)%heroSlides\.length/);
});

test('premium hero styling is responsive and respects reduced-motion preferences', () => {
  assert.match(css, /\.sm-fsale-hero-premium\{/);
  assert.match(css, /\.sm-fsale-hero-footer\{/);
  assert.match(css, /\.sm-fsale-hero-arrow/);
  assert.match(css, /@media\(max-width:760px\)/);
  assert.match(css, /@media\(prefers-reduced-motion:reduce\)/);
});

test('existing product deals, countdown binding, and purchase controls remain in the Flash Sale page', () => {
  assert.match(page, /Today’s Flash Sale/);
  assert.match(page, /data-fsale-add=/);
  assert.match(page, /data-fsale-save=/);
  assert.match(page, /data-fsale-category=/);
  assert.match(page, /window\.add\(id,1,b\)/);
  assert.match(page, /window\.shopMoreFlashSaleTick=function/);
});
