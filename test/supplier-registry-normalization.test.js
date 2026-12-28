'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeSupplierProduct } = require('../lib/suppliers/registry');

function record(overrides = {}) {
  return {
    id: 'supplier-item-1',
    title: 'Test product',
    description: 'A test product',
    category: 'General',
    source_cost: 10,
    shipping_cost: 0,
    stock: 5,
    currency: 'USD',
    image_url: 'https://cdn.example.test/product.jpg',
    source_url: 'https://supplier.example.test/product/1',
    ...overrides
  };
}

test('supplier normalisation applies the same landed-cost and markup rules to all providers', () => {
  for (const provider of ['aliexpress', 'cjdropshipping', 'alibaba']) {
    const normalized = normalizeSupplierProduct(provider, record(), { exchangeRate: 1500, currency: 'USD' });
    assert.equal(normalized.source_cost, 10);
    assert.equal(normalized.landed_cost, 15000);
    assert.equal(normalized.markup_percent, 50);
    assert.equal(normalized.suggested_price, 22500);
    assert.equal(normalized.source_stock, 5);
  }
});

test('supplier-specific price aliases are normalised without treating original prices as current cost', () => {
  const cases = [
    ['aliexpress', { title: 'Ali item', target_sale_price: 'USD 8.25', available_stock: 4 }],
    ['cjdropshipping', { title: 'CJ item', variantSellPrice: '8.25', inventory: 4 }],
    ['alibaba', { title: 'Alibaba item', minPrice: '8.25', availableQuantity: 4 }]
  ];
  for (const [provider, input] of cases) {
    const normalized = normalizeSupplierProduct(provider, input, { exchangeRate: 1000, currency: 'USD' });
    assert.equal(normalized.source_cost, 8.25);
    assert.equal(normalized.source_stock, 4);
    assert.equal(normalized.suggested_price, 12375);
  }
});

test('supplier normalisation rejects price ranges instead of guessing a unit cost', () => {
  assert.throws(
    () => normalizeSupplierProduct('alibaba', record({ source_cost: '10-15' }), { exchangeRate: 1500 }),
    /single numeric amount, not a range/
  );
});

test('supplier normalisation rejects invalid stock, unsafe URLs and invalid exchange rates', () => {
  assert.throws(
    () => normalizeSupplierProduct('aliexpress', record({ stock: -1 }), { exchangeRate: 1500 }),
    /stock must be a whole number/
  );
  assert.throws(
    () => normalizeSupplierProduct('cjdropshipping', record({ source_url: 'https://user:pass@example.test/item' }), { exchangeRate: 1500 }),
    /without embedded credentials/
  );
  assert.throws(
    () => normalizeSupplierProduct('alibaba', record(), { exchangeRate: 0 }),
    /valid currency-to-NGN exchange rate/
  );
});
