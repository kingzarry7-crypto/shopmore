const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('Account quick-action icons stay plain on white cards', () => {
  const styles = html.slice(html.indexOf('id="shopmore-account-plain-icons-v1"'));
  assert.match(styles, /\.sm-account-quick-grid \.sm-qa-icon\{[^}]*background:transparent!important/);
  assert.match(styles, /\.sm-account-quick-grid \.sm-qa-icon\{[^}]*color:#26352f!important/);
  assert.match(styles, /\.sm-account-stats i\{[^}]*background:transparent!important/);
  assert.match(styles, /\.sm-account-stats i\{[^}]*color:#26352f!important/);
  assert.match(styles, /\.sm-account-stats i\{[^}]*border-radius:0!important/);
});

test('Account card backgrounds remain white', () => {
  const styles = html.slice(html.indexOf('id="shopmore-account-plain-icons-v1"'));
  assert.match(styles, /#app \.sm-account-quick-grid \.sm-qa-icon/);
  assert.match(styles, /#app \.sm-account-stats i/);
  assert.doesNotMatch(styles, /\.sm-account-quick-grid>a\{[^}]*background:(?!#fff)/);
});
