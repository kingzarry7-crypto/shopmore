const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '..', 'assets', 'premium.css'), 'utf8');

test('About and Why pages keep photo cards while returns guidance lives in Shipping Information', () => {
  assert.match(html, /sm-about-feature-cards[\s\S]*?<img[^>]+alt=/);
  assert.match(html, /sm-policy-card-grid[\s\S]*?<img[^>]+alt=/);
  assert.match(html, /sm-why-photo-cards[\s\S]*?<img[^>]+alt=/);
});

test('information photo cards have responsive layouts and readable copy', () => {
  assert.match(css, /#app \.sm-visual-card-grid\{display:grid;grid-template-columns:repeat\(3/);
  assert.match(css, /#app \.sm-visual-card>img\{display:block;width:100%;height:[^}]+object-fit:cover/);
  assert.match(css, /@media\(max-width:760px\)[\s\S]*#app \.sm-visual-card-grid\{grid-template-columns:repeat\(2/);
  assert.match(css, /@media\(max-width:430px\)[\s\S]*#app \.sm-visual-card-grid\{grid-template-columns:minmax\(0,1fr\)/);
});
