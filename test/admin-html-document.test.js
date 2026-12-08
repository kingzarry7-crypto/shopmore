const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('admin HTML ends at its single closing html tag with no leaked JavaScript after the document', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  const closingTag = '</html>';
  const closingTagCount = html.split(closingTag).length - 1;

  assert.equal(closingTagCount, 1, 'admin.html must contain exactly one closing </html> tag');
  const closingIndex = html.indexOf(closingTag);
  assert.equal(html.slice(closingIndex + closingTag.length).trim(), '', 'no source or visible text may follow </html>');

  const openingScriptCount = html.split('<script').length - 1;
  const closingScriptCount = html.split('</script>').length - 1;
  assert.equal(closingScriptCount, openingScriptCount, 'all admin script tags must close inside the document');

  assert.match(html, /async function submitCJSearch\(form\)/);
  assert.match(html, /async function loadCJProductDetails\(button\)/);
  assert.match(html, /async function requestCJShippingQuote\(form\)/);
});


test('promotion create and edit product pickers display catalogue images with safe fallbacks', () => { // regression guard for admin product thumbnails
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  assert.match(html, /function promotionProductOption\(p,selected,attribute\)/);
  assert.match(html, /function renderPromotionProductPicker\(\)/);
  assert.match(html, /function renderPromotionEditProductPicker\(\)/);
  assert.match(html, /data-promotion-edit-product/);
  assert.match(html, /promotionEditProductSelection\.clear\(\)/);
  assert.ok(html.includes("productIds:scope==='products'?[...promotionEditProductSelection]:[]"));
  assert.match(html, /function bindPromotionProductImageFallbacks\(root\)/);
  assert.match(html, /bindPromotionProductImageFallbacks\(root\);\$\$\('\[data-edit-promotion\]'\)/);
  assert.match(html, /selectedProducts\.slice\(0,4\)/);
});


test('admin Orders panel renders before delivery and store performance panels', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
  const start = html.indexOf('function ordersView()');
  const end = html.indexOf('\\nfunction variantEditorRow', start);
  assert.ok(start >= 0 && end > start, 'ordersView function should be present');
  const view = html.slice(start, end);
  const ordersFirst = view.indexOf('return \'<div class="panel"><h2>Orders</h2>');
  const lowerPanels = view.indexOf(`+'</div></div>'+deliveryOverview+alerts}`);
  assert.ok(ordersFirst >= 0, 'Orders should be the first rendered panel');
  assert.ok(lowerPanels > ordersFirst, 'Delivery and performance panels should follow Orders');
});
