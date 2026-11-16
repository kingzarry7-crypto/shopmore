const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('product detail exposes a WhatsApp share link containing product name, price and canonical URL', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  assert.ok(html.includes('var productShareUrl=location.origin+"/product/"+encodeURIComponent(p.slug)'));
  assert.ok(html.includes('var whatsappShareText="Check out "+p.title+" on ShopMore! Price: "+money(p.price)+". View product: "+productShareUrl'));
  assert.ok(html.includes('var productShareWa="https://wa.me/?text="+encodeURIComponent(whatsappShareText)'));
  assert.ok(html.includes('class="btn shopmore-share-whatsapp"'));
  assert.ok(html.includes('Share on WhatsApp'));
  assert.ok(html.includes('rel="noopener noreferrer"'));
});
