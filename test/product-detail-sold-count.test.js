const test = require('node:test');
const assert = require('node:assert/strict');
const { aggregateProductSales } = require('../api/products');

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

test('product detail displays the sales count next to the product rating', () => {
  const fs = require('node:fs');
  const html = fs.readFileSync(require('node:path').join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /class="product-sold-count"/);
  assert.match(html, /p\.sales_count/);
  assert.match(html, /Sales data unavailable/);
});
