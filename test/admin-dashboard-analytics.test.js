const test = require('node:test');
const assert = require('node:assert/strict');
const { summarizeAdminData, filterAdminOrders } = require('../lib/admin-analytics');

test('admin summary counts paid revenue separately from fulfilment and groups sales by period', () => {
  const now = new Date('2026-11-03T12:00:00.000Z');
  const orders = [
    { id: 'a', created_at: '2026-11-03T08:00:00.000Z', payment_status: 'paid', status: 'processing', total: 1200, order_items: [{ title: 'Bag', quantity: 2 }] },
    { id: 'b', created_at: '2026-10-30T08:00:00.000Z', payment_status: 'pending', status: 'pending', total: 900, order_items: [{ title: 'Bag', quantity: 1 }] },
    { id: 'c', created_at: '2026-10-02T08:00:00.000Z', payment_status: 'paid', status: 'delivered', total: 500, order_items: [{ title: 'Shoes', quantity: 1 }] }
  ];
  const summary = summarizeAdminData(orders, [
    { id: 'p1', title: 'Bag', stock: 2, active: true },
    { id: 'p2', title: 'Shoes', stock: 0, active: true }
  ], now);
  assert.equal(summary.paidRevenue, 1700);
  assert.equal(summary.pendingPaymentCount, 1);
  assert.equal(summary.pendingPaymentValue, 900);
  assert.equal(summary.sales.today, 1200);
  assert.equal(summary.sales.week, 1200);
  assert.equal(summary.sales.month, 1200);
  assert.equal(summary.bestSellers[0].title, 'Bag');
  assert.equal(summary.bestSellers[0].quantity, 2);
  assert.deepEqual(summary.stockAlerts.map(item => item.title), ['Shoes', 'Bag']);
});

test('admin order filters search customer details and independently filter payment and fulfilment states', () => {
  const orders = [
    { id: 'abc-123', first_name: 'Ada', last_name: 'Okafor', email: 'ada@example.com', phone: '0801', payment_status: 'paid', status: 'shipped', created_at: '2026-11-02T10:00:00.000Z' },
    { id: 'def-456', first_name: 'Bola', last_name: 'Ayo', email: 'bola@example.com', phone: '0802', payment_status: 'pending', status: 'pending', created_at: '2026-11-01T10:00:00.000Z' }
  ];
  assert.deepEqual(filterAdminOrders(orders, { search: 'ada@example.com' }).map(order => order.id), ['abc-123']);
  assert.deepEqual(filterAdminOrders(orders, { paymentStatus: 'pending', fulfilmentStatus: 'pending' }).map(order => order.id), ['def-456']);
  assert.deepEqual(filterAdminOrders(orders, { from: '2026-11-02', to: '2026-11-02' }).map(order => order.id), ['abc-123']);
});

test('stock alerts respect each product low-stock threshold and retain the default of five', () => {
  const summary = summarizeAdminData([], [
    { id: 'a', title: 'Default threshold', stock: 5, active: true },
    { id: 'b', title: 'Custom threshold', stock: 7, low_stock_threshold: 8, active: true },
    { id: 'c', title: 'Above threshold', stock: 9, low_stock_threshold: 8, active: true }
  ]);
  assert.deepEqual(summary.stockAlerts.map(item => item.title), ['Default threshold', 'Custom threshold']);
  assert.equal(summary.stockAlerts[1].lowStockThreshold, 8);
});
