const { test } = require('node:test');
const assert = require('node:assert/strict');
const { DEFAULT_STORE_SETTINGS, normalizeStoreSettings, loadStoreSettings, normalizeDeliveryArea, normalizeNigerianState, NIGERIAN_STATES, isDeliveryAreaSupported, resolveDeliveryFee } = require('../api/_store-settings');

test('store settings preserve the current ShopMore shipping defaults when the row is empty', () => {
  const settings = normalizeStoreSettings(null);
  assert.equal(settings.shipping_fee, 1500);
  assert.equal(settings.free_shipping_from, 75000);
  assert.deepEqual(settings.delivery_areas, []);
});

test('store settings expose persisted shipping configuration but never manual receiving accounts', () => {
  const settings = normalizeStoreSettings({
    shipping_fee: 2200,
    free_shipping_from: 90000,
    opay_account_name: 'ShopMore',
    opay_account_number: '0123456789',
    internal_note: 'must not be exposed'
  });
  assert.equal(settings.shipping_fee, 2200);
  assert.equal(settings.free_shipping_from, 90000);
  assert.equal(Object.hasOwn(settings, 'opay_account_number'), false);
  assert.equal(Object.hasOwn(settings, 'opay_account_name'), false);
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


test('delivery coverage includes every Nigerian state and the Federal Capital Territory', () => {
  assert.equal(NIGERIAN_STATES.length, 37);
  assert.equal(normalizeNigerianState('FCT'), 'fct');
  assert.equal(normalizeNigerianState('Abuja (FCT)'), 'fct');
  for (const state of NIGERIAN_STATES) {
    assert.equal(isDeliveryAreaSupported('Any town', state, ['Ikeja, Lagos']), true, state);
  }
});

test('delivery accepts any non-empty Nigerian city and rejects unknown states', () => {
  assert.equal(isDeliveryAreaSupported('  Gashua  ', 'Yobe', ['Ikeja, Lagos']), true);
  assert.equal(isDeliveryAreaSupported('Uyo', 'Akwa Ibom', []), true);
  assert.equal(isDeliveryAreaSupported('London', 'England', []), false);
  assert.equal(isDeliveryAreaSupported('', 'Lagos', []), false);
});

test('legacy delivery-area formatting helper still rejects ambiguous entries', () => {
  assert.equal(normalizeDeliveryArea('Lagos'), '');
  assert.equal(normalizeDeliveryArea('Ikeja, Lagos, Nigeria'), '');
  assert.equal(normalizeDeliveryArea(', Lagos'), '');
});

test('each configured city and state resolves to its own delivery fee', () => {
  const settings = { shipping_fee: 1500, delivery_areas: [
    { city: 'Ikeja', state: 'Lagos', fee: 2500 },
    { city: 'Lekki', state: 'Lagos', fee: 3200 },
    { city: 'Owerri', state: 'Imo', fee: 2100 }
  ] };
  assert.equal(resolveDeliveryFee('ikeja', 'Lagos', settings), 2500);
  assert.equal(resolveDeliveryFee('Lekki', 'Lagos', settings), 3200);
  assert.equal(resolveDeliveryFee('Owerri', 'Imo', settings), 2100);
  assert.equal(resolveDeliveryFee('Uyo', 'Akwa Ibom', settings), 1500);
});
