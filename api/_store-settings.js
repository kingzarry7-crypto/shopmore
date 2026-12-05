const DEFAULT_STORE_SETTINGS = Object.freeze({
  store_name: 'ShopMore',
  support_email: '',
  support_phone: '',
  announcement: 'Shop More · Quality products and clear prices',
  shipping_fee: 1500,
  free_shipping_from: 75000,
  delivery_areas: [],
  opay_account_name: '',
  opay_account_number: '',
  palmpay_account_name: '',
  palmpay_account_number: '',
  social_tiktok_url: '',
  social_instagram_url: '',
  social_x_url: '',
  social_linkedin_url: '',
  popup_enabled: false,
  popup_image_url: '',
  popup_eyebrow: 'SHOPMORE EXCLUSIVE',
  popup_title: 'Discover Something Special',
  popup_description: 'Explore our latest collections of fashion, electronics, beauty and everyday essentials. Find something you love at ShopMore.',
  popup_button_label: 'Explore ShopMore',
  popup_button_url: '/#products',
  popup_starts_at: null,
  popup_ends_at: null,
  popup_delay_seconds: 2,
  popup_repeat_days: 1,
  popup_max_per_day: 1,
  flash_text_enabled: false,
  flash_text_max_per_day: 1,
  flash_text_lines: 'Flash Sale\n30% Off\nToday Only\nShop Now\nshopmore.best'
});

const PUBLIC_FIELDS = [
  'store_name', 'support_email', 'support_phone', 'announcement',
  'shipping_fee', 'free_shipping_from', 'delivery_areas',
  'opay_account_name', 'opay_account_number',
  'palmpay_account_name', 'palmpay_account_number',
  'social_tiktok_url', 'social_instagram_url', 'social_x_url', 'social_linkedin_url',
  'popup_enabled', 'popup_image_url', 'popup_eyebrow', 'popup_title',
  'popup_description', 'popup_button_label', 'popup_button_url',
  'popup_starts_at', 'popup_ends_at', 'popup_delay_seconds', 'popup_repeat_days', 'popup_max_per_day',
  'flash_text_enabled', 'flash_text_lines', 'flash_text_max_per_day'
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

function isPaymentMethodConfigured(settings, provider) {
  const value = settings || {};
  if (provider === 'opay') return Boolean(String(value.opay_account_name || '').trim() && String(value.opay_account_number || '').trim());
  if (provider === 'palmpay') return Boolean(String(value.palmpay_account_name || '').trim() && String(value.palmpay_account_number || '').trim());
  return false;
}

function normalizeDeliveryArea(value) {
  const parts = String(value == null ? '' : value).split(',');
  if (parts.length !== 2) return '';
  const city = parts[0].trim().replace(/\s+/g, ' ');
  const state = parts[1].trim().replace(/\s+/g, ' ');
  if (!city || !state || city.length > 60 || state.length > 60) return '';
  return city.toLocaleLowerCase('en-NG') + ', ' + state.toLocaleLowerCase('en-NG');
}

const NIGERIAN_STATES = Object.freeze([
  'Abia', 'Adamawa', 'Akwa Ibom', 'Anambra', 'Bauchi', 'Bayelsa', 'Benue',
  'Borno', 'Cross River', 'Delta', 'Ebonyi', 'Edo', 'Ekiti', 'Enugu', 'FCT',
  'Gombe', 'Imo', 'Jigawa', 'Kaduna', 'Kano', 'Katsina', 'Kebbi', 'Kogi',
  'Kwara', 'Lagos', 'Nasarawa', 'Niger', 'Ogun', 'Ondo', 'Osun', 'Oyo',
  'Plateau', 'Rivers', 'Sokoto', 'Taraba', 'Yobe', 'Zamfara'
]);

function normalizeNigerianState(value) {
  const state = String(value || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-NG');
  if (state === 'abuja' || state === 'abuja (fct)' || state === 'federal capital territory' || state === 'federal capital territory (abuja)') return 'fct';
  return NIGERIAN_STATES.find(item => item.toLocaleLowerCase('en-NG') === state)?.toLocaleLowerCase('en-NG') || '';
}

function isDeliveryAreaSupported(city, state) {
  return Boolean(String(city || '').trim() && normalizeNigerianState(state));
}

function resolveDeliveryFee(city, state, settings) {
  const value = settings || {};
  const cityKey = String(city || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-NG');
  const stateKey = normalizeNigerianState(state);
  const rates = Array.isArray(value.delivery_areas) ? value.delivery_areas : [];
  const match = rates.find(area => {
    if (!area || typeof area !== 'object') return false;
    return String(area.city || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-NG') === cityKey &&
      normalizeNigerianState(area.state) === stateKey;
  });
  if (match && Number.isSafeInteger(Number(match.fee)) && Number(match.fee) >= 0) return Number(match.fee);
  return Number(value.shipping_fee ?? DEFAULT_STORE_SETTINGS.shipping_fee);
}

module.exports = {
  DEFAULT_STORE_SETTINGS, PUBLIC_FIELDS, normalizeStoreSettings, loadStoreSettings,
  normalizeDeliveryArea, normalizeNigerianState, NIGERIAN_STATES, isDeliveryAreaSupported, resolveDeliveryFee,
  isPaymentMethodConfigured
};
