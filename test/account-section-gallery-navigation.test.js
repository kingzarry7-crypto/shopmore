const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = () => fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('account section routes reveal the selected panel instead of retaining its hidden dashboard state', () => {
  const source = html();
  const renderer = source.slice(source.indexOf('function renderAccountSectionPage'), source.indexOf('function openSettingsPanel'));
  assert.match(renderer, /typeof accountView\.then!=="function"/);
  assert.match(renderer, /var visibleSection=match\[0\]\.replace/);
  assert.match(renderer, /attrs\.replace\(" data-account-panel",""\)\.replace\(" hidden",""\)/);
  assert.match(renderer, /\+visibleSection\+/);
  assert.match(renderer, /Back to Account/);
});

test('full-size product photos stay inside ShopMore and provide a working back path', () => {
  const source = html();
  const gallery = source.slice(source.indexOf('function renderProductGallery'), source.indexOf('function authInputMode'));
  assert.match(gallery, /data-close aria-label="Close photo gallery and return to product"/);
  assert.match(gallery, /Tap × or use your device Back button to return/);
  assert.doesNotMatch(gallery, /target="_blank"/);
  assert.doesNotMatch(gallery, /product-gallery-original-link/);
  assert.match(gallery, /history\.pushState\(\{shopMoreGallery:true\}/);
  assert.match(gallery, /function closeModal\(\)\{var goBack=galleryHistoryOpen/);
  assert.match(source, /addEventListener\("popstate",function\(\)\{galleryHistoryOpen=false;closeModal\(\);render\(false\)\}\)/);
});
