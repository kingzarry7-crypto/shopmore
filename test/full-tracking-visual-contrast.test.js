const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '..', 'assets', 'premium.css'), 'utf8');

test('full tracking page uses dedicated responsive layout classes', () => {
  assert.match(html, /class="container page sm-track-page"/);
  assert.match(html, /id="track-form" class="panel sm-track-form"/);
  assert.match(html, /class="sm-track-result-grid"/);
  assert.match(html, /class="panel sm-track-timeline-card"/);
  assert.match(html, /class="panel sm-track-details-card"/);
  assert.match(html, /class="panel sm-track-help-card"/);
});

test('full tracking page defines readable high-contrast text and mobile layout', () => {
  assert.match(css, /#app \.sm-track-page>h1[^}]*color:#172b22/s);
  assert.match(css, /#app \.sm-track-form \.field input[^}]*color:#172b22!important/s);
  assert.match(css, /#app \.sm-track-timeline-card \.small[^}]*color:#64766b!important/s);
  assert.match(css, /@media\(max-width:680px\)[\s\S]*#app \.sm-track-result-grid\{grid-template-columns:minmax\(0,1fr\)/);
});
