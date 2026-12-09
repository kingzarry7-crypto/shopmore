const test = require('node:test');
const assert = require('node:assert/strict');
const { aggregateProductSales, deduplicateProductsByTitle } = require('../api/products');

test('public product sales count uses paid quantities and excludes cancelled, failed and refunded orders', () => {
  const products = [{ id: 'p1', title: 'Bag' }, { id: 'p2', title: 'Shoes' }];
  const orders = [
    { payment_status: 'paid', status: 'delivered', order_items: [{ product_id: 'p1', quantity: 2 }, { product_id: 'p1', quantity: 1 }] },
    { payment_status: 'paid', status: 'processing', order_items: [{ product_id: 'p2', quantity: 3 }] },
    { payment_status: 'paid', status: 'cancelled', order_items: [{ product_id: 'p1', quantity: 9 }] },
    { payment_status: 'paid', status: 'refunded', order_items: [{ product_id: 'p1', quantity: 7 }] },
    { payment_status: 'pending', status: 'processing', order_items: [{ product_id: 'p1', quantity: 8 }] },
    { payment_status: 'paid', status: 'failed', order_items: [{ product_id: 'p2', quantity: 5 }] }
  ];
  const result = aggregateProductSales(products, orders);
  assert.deepEqual(result.map(product => [product.id, product.sales_count]), [['p1', 3], ['p2', 3]]);
});

test('products with no qualifying sales show a real zero count', () => {
  const result = aggregateProductSales([{ id: 'p1' }], []);
  assert.equal(result[0].sales_count, 0);
});

test('invalid quantities and unmatched product ids are ignored', () => {
  const result = aggregateProductSales([{ id: 'p1' }], [{
    payment_status: 'paid',
    status: 'delivered',
    order_items: [
      { product_id: 'p1', quantity: 1 },
      { product_id: 'p1', quantity: -2 },
      { product_id: 'p1', quantity: 1.5 },
      { product_id: 'other', quantity: 4 }
    ]
  }]);
  assert.equal(result[0].sales_count, 1);
});

test('manual admin-entered sales totals never appear in public verified counts', () => {
  const result = aggregateProductSales([{ id: 'p1', manual_sales_count: 79000 }], []);
  assert.equal(result[0].sales_count, 0);
  assert.equal(Object.hasOwn(result[0], 'manual_sales_count'), false);
});

test('duplicate active listings with the same normalized title collapse to the newest listing', () => {
  const products = [
    { id: 'new', title: 'Redmi 14C', price: 198786 },
    { id: 'old', title: ' REDMI-14C ', price: 200000 },
    { id: 'flip', title: '2G Mini Flip Phone', price: 36785 },
    { id: 'watch', title: "Women's Wristwatch", price: 8565 }
  ];
  assert.deepEqual(deduplicateProductsByTitle(products).map(product => product.id), ['new', 'flip', 'watch']);
});

test('public product detail no longer displays sales counts or unavailable-sales claims', () => {
  const fs = require('node:fs');
  const html = fs.readFileSync(require('node:path').join(__dirname, '..', 'index.html'), 'utf8');
  assert.doesNotMatch(html, /class="product-sold-count"/);
  assert.doesNotMatch(html, /shopmore-card-sold-count/);
  assert.doesNotMatch(html, /Sales data unavailable/);
  assert.match(html, /shopmore-catalog-trust-cleanup/);
  assert.match(html, /-webkit-line-clamp:unset!important/);
});
