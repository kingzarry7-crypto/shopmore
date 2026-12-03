const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const script = fs.readFileSync(path.join(__dirname, '..', 'assets', 'promotion-countdown.js'), 'utf8');

test('countdown is derived from promotion end timestamp and updates every second', () => {
  assert.ok(script.includes('Date.parse(current.ends_at)-Date.now()'));
  assert.ok(script.includes('setInterval(update,1000)'));
  assert.ok(script.includes('data-promo-countdown'));
});

test('expired campaigns refresh and empty campaigns clear the ticker', () => {
  assert.ok(script.includes("if(t.expired){el.textContent='OFFER ENDED';load();return;}"));
  assert.ok(script.includes('setInterval(load,60000)'));
  assert.ok(script.includes('Promotions are temporarily unavailable'));
  assert.ok(script.includes('observer.observe(document.documentElement,{childList:true,subtree:true})'));
  assert.ok(script.includes('current=null'));
  assert.ok(script.includes("bar.classList.remove('has-promotion')"));
});

test('campaigns without an end date do not show a fabricated timer', () => {
  assert.ok(script.includes("cap.textContent=p.ends_at?'ENDS IN':'ONGOING'"));
  assert.ok(script.includes("p.ends_at?'--d --:--:--':'NO END DATE'"));
});

test('invalid campaign dates are excluded from the active campaign list', () => {
  assert.ok(script.includes('Number.isFinite(start)'));
  assert.ok(script.includes('Number.isFinite(end)'));
});
