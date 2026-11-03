const DEFAULT_STORE_SETTINGS = Object.freeze({
  store_name: 'ShopMore',
  support_email: '',
  support_phone: '',
  announcement: 'Free delivery on orders over ₦75,000 · Pay with OPay',
  shipping_fee: 1500,
  free_shipping_from: 75000,
  delivery_areas: [],
  opay_account_name: '',
  opay_account_number: '',
  palmpay_account_name: '',
  palmpay_account_number: ''
});

const PUBLIC_FIELDS = [
  'store_name', 'support_email', 'support_phone', 'announcement',
  'shipping_fee', 'free_shipping_from', 'delivery_areas',
  'opay_account_name', 'opay_account_number',
  'palmpay_account_name', 'palmpay_account_number'
];

function normalizeStoreSettings(row) {
  const value = row || {};
  return Object.assign({}, DEFAULT_STORE_SETTINGS, ...PUBLIC_FIELDS.map(key => ({
    [key]: value[key] === undefined || value[key] === null ? DEFAULT_STORE_SETTINGS[key] : value[key]
  })));
}

async function loadStoreSettings(supa) {
  const response = await supa('/rest/v1/store_settings?id=eq.1&select=*', {}, true);
  if (!response.ok) throw new Error('Store settings are unavailable (' + response.status + ')');
  const rows = await response.json();
  return normalizeStoreSettings(rows[0]);
}

function normalizeDeliveryArea(value) {
  const parts = String(value == null ? '' : value).split(',');
  if (parts.length !== 2) return '';
  const city = parts[0].trim().replace(/\s+/g, ' ');
  const state = parts[1].trim().replace(/\s+/g, ' ');
  if (!city || !state || city.length > 60 || state.length > 60) return '';
  return city.toLocaleLowerCase('en-NG') + ', ' + state.toLocaleLowerCase('en-NG');
}

function isDeliveryAreaSupported(city, state, deliveryAreas) {
  if (!Array.isArray(deliveryAreas) || deliveryAreas.length === 0) return true;
  const destination = normalizeDeliveryArea(String(city || '') + ', ' + String(state || ''));
  if (!destination) return false;
  return deliveryAreas.some(area => normalizeDeliveryArea(area) === destination);
}

module.exports = {
  DEFAULT_STORE_SETTINGS, PUBLIC_FIELDS, normalizeStoreSettings, loadStoreSettings,
  normalizeDeliveryArea, isDeliveryAreaSupported
};
