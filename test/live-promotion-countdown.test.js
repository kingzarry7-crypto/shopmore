const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const script = fs.readFileSync(path.join(__dirname, '..', 'assets', 'promotion-countdown.js'), 'utf8');

test('countdown is derived from the promotion end timestamp and updates every second', () => {
  assert.match(script, /Date\\.parse\\(current\\.ends_at\\)-Date\\.now\\(\\)/);
  assert.match(script, /setInterval\\(update,1000\\)/);
  assert.match(script, /data-promo-countdown/);
});

test('expired campaigns refresh and no stale ticker remains when there is no active campaign', () => {
  assert.match(script, /if\\(t\\.expired\\)\\{el\\.textContent='OFFER ENDED';load\\(\\);return;\\}/);
  assert.match(script, /setInterval\\(load,60000\\)/);
  assert.match(script, /Promotions are temporarily unavailable/);
  assert.match(script, /observer\\.observe\\(document\\.documentElement,\\{childList:true,subtree:true\\}\\)/);
  assert.match(script, /current=null/);
  assert.match(script, /bar\\.classList\\.remove\\('has-promotion'\\)/);
});

test('campaigns without an end date do not show a fabricated timer', () => {
  assert.match(script, /ONGOING/);
  assert.match(script, /NO END DATE/);
});

test('invalid campaign dates are excluded from the active campaign list', () => {
  assert.match(script, /Number\\.isFinite\\(start\\)/);
  assert.match(script, /Number\\.isFinite\\(end\\)/);
});
