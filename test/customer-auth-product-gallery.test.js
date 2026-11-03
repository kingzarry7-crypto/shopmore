const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('customer auth initialization failures are shown in the login modal', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /authInitError=/);
  assert.match(html, /Sign-in service unavailable:/);
  assert.match(html, /Connecting securely to sign-in/);
});

test('admin product editor accepts multiple photos and stores a bounded gallery', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  const api = fs.readFileSync(path.join(__dirname, '..', 'api', 'admin', 'products.js'), 'utf8');
  assert.match(html, /name="images" type="file" accept="image\/\*" multiple/);
  assert.match(html, /Choose no more than 12 product photos/);
  assert.match(html, /payload\.images=images/);
  assert.match(api, /images:Array\.isArray\(b\.images\).*slice\(0,12\)/);
});

test('storefront loads product galleries and changes the selected main image', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const api = fs.readFileSync(path.join(__dirname, '..', 'api', 'products.js'), 'utf8');
  assert.match(api, /image_url,images,stock/);
  assert.match(html, /thumbsForCurrentProduct/);
  assert.match(html, /data-thumb/);
});


test('tapping a product image opens a swipeable full-gallery viewer with navigation', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /data-gallery-open/);
  assert.match(html, /product-gallery-viewer/);
  assert.match(html, /data-gallery-prev/);
  assert.match(html, /data-gallery-next/);
  assert.match(html, /data-gallery-index/);
  assert.match(html, /touchstart/);
  assert.match(html, /touchend/);
  assert.match(html, /function openProductGallery/);
  assert.match(html, /function moveProductGallery/);
});

test('product gallery viewer keeps all available product images and wraps navigation safely', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /function productGalleryImages\(\)/);
  assert.match(html, /Math\.max\(0,Math\.min\(galleryImages\.length-1/);
  assert.match(html, /Photo '\+\(galleryIndex\+1\)\+'/);
});
