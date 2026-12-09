'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('only HOT Flash Sale product badges receive the rising shake animation', () => {
  const script = read('assets/flash-sale-page.js');
  const styles = read('assets/flash-sale-page.css');

  assert.ok(script.includes("label==="HOT"?' class="sm-fsale-hot-badge"':''"));
  assert.ok(styles.includes('.sm-fsale-photo>b.sm-fsale-hot-badge'));
  assert.ok(styles.includes('animation:sm-fsale-hot-launch'));
  assert.ok(styles.includes('@keyframes sm-fsale-hot-launch'));
  assert.ok(styles.includes('@media(prefers-reduced-motion:reduce){.sm-fsale-photo>b.sm-fsale-hot-badge{animation:none!important'));
});
