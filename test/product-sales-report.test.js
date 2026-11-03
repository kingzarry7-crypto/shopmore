const test = require('node:test');
const assert = require('node:assert/strict');
const { buildProductSalesReport } = require('../lib/admin-analytics');

test('product sales report counts paid non-cancelled item revenue only', () => {
  const products = [{ id: 'p1', title: 'Bag', category: 'Bags' }, { id: 'p2', title: 'Shoes', category: 'Shoes' }];
  const orders = [
    { id: 'paid', created_at: '2026-11-02T10:00:00Z', payment_status: 'paid', status: 'delivered', shipping: 500, order_items: [{ product_id: 'p1', title: 'Bag', quantity: 2, price: 1200 }] },
    { id: 'cancelled', payment_status: 'paid', status: 'cancelled', order_items: [{ product_id: 'p1', quantity: 9, price: 1200 }] },
    { id: 'pending', payment_status: 'pending', status: 'processing', order_items: [{ product_id: 'p1', quantity: 8, price: 1200 }] }
  ];
  const report = buildProductSalesReport(orders, products, { from: '2026-11-01', to: '2026-11-03', sort: 'revenue' });
  assert.equal(report.eligibleOrderCount, 1);
  assert.deepEqual(report.rows.map(x => [x.id, x.quantity, x.revenue]), [['p1', 2, 2400], ['p2', 0, 0]]);
  assert.equal(report.rows[1].salesStatus, 'no_sales');
});

test('product sales report distinguishes no paid orders from products with no sales', () => {
  const products = [{ id: 'p1', title: 'Bag' }];
  const empty = buildProductSalesReport([], products);
  assert.equal(empty.hasData, false);
  assert.equal(empty.dataStatus, 'no_paid_orders');
  const active = buildProductSalesReport([{ payment_status: 'paid', status: 'processing', order_items: [] }], products);
  assert.equal(active.hasData, true);
  assert.equal(active.rows[0].salesStatus, 'no_sales');
});

test('product report filters dates and paginates the sorted product list', () => {
  const products = [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }, { id: 'c', title: 'C' }];
  const orders = [
    { id: 'new', created_at: '2026-11-02T10:00:00Z', payment_status: 'paid', status: 'processing', order_items: [{ product_id: 'a', quantity: 1, price: 100 }, { product_id: 'b', quantity: 3, price: 20 }] },
    { id: 'old', created_at: '2026-10-01T10:00:00Z', payment_status: 'paid', status: 'processing', order_items: [{ product_id: 'c', quantity: 5, price: 50 }] },
    { id: 'failed', created_at: '2026-11-02T12:00:00Z', payment_status: 'paid', status: 'failed', order_items: [{ product_id: 'c', quantity: 10, price: 50 }] }
  ];
  const report = buildProductSalesReport(orders, products, { from: '2026-11-02', to: '2026-11-02', sort: 'units', offset: 1, limit: 1 });
  assert.equal(report.total, 3);
  assert.deepEqual(report.rows.map(row => row.id), ['a']);
  assert.equal(report.rows[0].quantity, 1);
  assert.equal(report.eligibleOrderCount, 1);
});
