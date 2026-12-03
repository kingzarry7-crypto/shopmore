const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const script = fs.readFileSync(path.join(__dirname, '..', 'assets', 'promotion-countdown.js'), 'utf8');

test('countdown is derived from the promotion end timestamp and updates every second', () => {
  assert.match(script, /Date\.parse\(current\.ends_at\)-Date\.now\(\)/);
  assert.match(script, /setInterval\(update,1000\)/);
  assert.match(script, /days, '\+t\.h\+' hours, '\+t\.m\+' minutes and '\+t\.s\+' seconds remaining/);
});

test('expired campaigns are refreshed and do not retain a stale countdown', () => {
  assert.match(script, /if\(t\.expired\)\{el\.textContent='OFFER ENDED';load\(\);return;\}/);
  assert.match(script, /setInterval\(load,60000\)/);
  assert.ok(script.includes("current=null;bar.classList.remove('has-promotion')"), 'empty campaigns clear the previous promotion');
});

test('campaigns without an end date are identified honestly without a fabricated timer', () => {
  assert.match(script, /cap\.textContent=p\.ends_at\?'ENDS IN':'ONGOING'/);
  assert.match(script, /p\.ends_at\?'--d --:--:--':'NO END DATE'/);
});

test('invalid end timestamps are not rendered as countdowns', () => {
  assert.ok(script.includes('Number.isFinite(start)') && script.includes('Number.isFinite(end)'), 'invalid campaign dates are excluded');
});
