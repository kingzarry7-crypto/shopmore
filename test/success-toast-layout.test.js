const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const storefront = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('success notifications are compact and sit slightly below center without moving errors', () => {
  const start = storefront.indexOf('function toast(m,type)');
  const end = storefront.indexOf('function shareProduct', start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const toast = storefront.slice(start, end);
  assert.match(toast, /top:\\\"\+\\"\(isError\?\\"50%\\":\\"56%\\"\)\+\\"/);
  assert.match(toast, /max-width:\\\"\+\\"\(isError\?\\"420px\\":\\"min\\\(300px, calc\\\(100vw - 32px\\\)\\\)\\"\)\+\\"/);
  assert.match(toast, /font-size:\\\"\+\\"\(isError\?\\"15px\\":\\"13px\\"\)\+\\"/);
  assert.match(toast, /padding:\\\"\+\\"\(isError\?\\"0\\":\\"7px 12px\\"\)\+\\"/);
});
