const { test } = require('node:test');
const assert = require('node:assert/strict');
const { DEFAULT_STORE_SETTINGS, normalizeStoreSettings, loadStoreSettings } = require('../api/_store-settings');

test('store settings preserve the current ShopMore shipping defaults when the row is empty', () => {
  const settings = normalizeStoreSettings(null);
  assert.equal(settings.shipping_fee, 1500);
  assert.equal(settings.free_shipping_from, 75000);
  assert.deepEqual(settings.delivery_areas, []);
});

test('store settings use persisted shipping and payment instructions without exposing extra columns', () => {
  const settings = normalizeStoreSettings({
    shipping_fee: 2200,
    free_shipping_from: 90000,
    opay_account_name: 'ShopMore',
    opay_account_number: '0123456789',
    internal_note: 'must not be exposed'
  });
  assert.equal(settings.shipping_fee, 2200);
  assert.equal(settings.free_shipping_from, 90000);
  assert.equal(settings.opay_account_number, '0123456789');
  assert.equal(Object.hasOwn(settings, 'internal_note'), false);
  assert.equal(DEFAULT_STORE_SETTINGS.store_name, 'ShopMore');
});

test('checkout reads the persisted store settings before calculating shipping', async () => {
  let requestedPath = '';
  const settings = await loadStoreSettings(async path => {
    requestedPath = path;
    return { ok: true, async json() { return [{ shipping_fee: 2500, free_shipping_from: 100000 }]; } };
  });
  assert.equal(requestedPath, '/rest/v1/store_settings?id=eq.1&select=*');
  assert.equal(settings.shipping_fee, 2500);
  assert.equal(settings.free_shipping_from, 100000);
});

test('checkout fails closed rather than silently charging stale shipping when settings cannot be loaded', async () => {
  await assert.rejects(
    loadStoreSettings(async () => ({ ok: false, status: 503 })),
    /Store settings are unavailable/
  );
});


const { normalizeDeliveryArea, isDeliveryAreaSupported } = require('../api/_store-settings');

test('delivery area matching is case-insensitive and ignores surrounding whitespace', () => {
  assert.equal(isDeliveryAreaSupported('  ikeja ', ' LAGOS ', ['Ikeja, Lagos']), true);
  assert.equal(isDeliveryAreaSupported('Surulere', 'Lagos', ['Ikeja, Lagos']), false);
});

test('an empty delivery-area list preserves unrestricted checkout', () => {
  assert.equal(isDeliveryAreaSupported('Abuja', 'FCT', []), true);
  assert.equal(isDeliveryAreaSupported('Abuja', 'FCT', null), true);
});

test('delivery area normalization rejects incomplete or ambiguous entries', () => {
  assert.equal(normalizeDeliveryArea('Lagos'), '');
  assert.equal(normalizeDeliveryArea('Ikeja, Lagos, Nigeria'), '');
  assert.equal(normalizeDeliveryArea(', Lagos'), '');
});
