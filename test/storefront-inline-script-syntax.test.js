const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('storefront inline JavaScript parses successfully', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter(([, attributes]) => !/\bsrc\s*=/i.test(attributes));

  assert.ok(scripts.length, 'storefront inline scripts should exist');
  for (const [index, [, , source]] of scripts.entries()) {
    assert.doesNotThrow(
      () => new vm.Script(source, { filename: `index.html:inline-script-${index + 1}` })
    );
  }
});
