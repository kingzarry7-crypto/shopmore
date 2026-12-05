const { json, requireAdmin, supa } = require('../_supabase');
const { normalizeStoreSettings, PUBLIC_FIELDS, normalizeNigerianState } = require('../_store-settings');

function cleanSettings(body) {
  const source = body && typeof body === 'object' ? body : {};
  const result = {};
  for (const key of PUBLIC_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(source, key)) result[key] = source[key];
  }
  if ('store_name' in result) result.store_name = String(result.store_name).trim().slice(0, 100);
  if ('support_email' in result) result.support_email = String(result.support_email).trim().slice(0, 200);
  if ('support_phone' in result) result.support_phone = String(result.support_phone).trim().slice(0, 40);
  if ('announcement' in result) result.announcement = String(result.announcement).trim().slice(0, 240);
  if ('popup_enabled' in result) result.popup_enabled = result.popup_enabled === true || result.popup_enabled === 'true' || result.popup_enabled === 'on';
  if ('flash_text_enabled' in result) result.flash_text_enabled = result.flash_text_enabled === true || result.flash_text_enabled === 'true' || result.flash_text_enabled === 'on';
  if ('flash_text_lines' in result) {
    const lines = String(result.flash_text_lines || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    if (lines.length > 10) throw new Error('Flash overlay supports up to 10 messages');
    if (lines.some(line => line.length > 80)) throw new Error('Each flash overlay message must be 80 characters or fewer');
    result.flash_text_lines = lines.join('\n');
  }
  for (const [key, max] of [['popup_eyebrow', 70], ['popup_title', 120], ['popup_description', 700], ['popup_button_label', 40]]) {
    if (key in result) result[key] = String(result[key] || '').trim().slice(0, max);
  }
  const socialHosts = { social_tiktok_url: ['tiktok.com'], social_instagram_url: ['instagram.com'], social_x_url: ['x.com', 'twitter.com'], social_linkedin_url: ['linkedin.com'] };
  for (const [key, hosts] of Object.entries(socialHosts)) {
    if (!(key in result)) continue;
    const value = String(result[key] || '').trim();
    if (!value) { result[key] = ''; continue; }
    let parsed;
    try { parsed = new URL(value); } catch (_) { throw new Error(key + ' must be a valid profile URL'); }
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (parsed.protocol !== 'https:' || !hosts.includes(host) || !parsed.pathname || parsed.pathname === '/') {
      throw new Error(key + ' must be a secure URL for ' + hosts.join(' or '));
    }
    result[key] = parsed.toString().slice(0, 500);
  }
  if ('popup_image_url' in result) {
    const urls = String(result.popup_image_url || '').split(/\r?\n/).map(value => value.trim()).filter(Boolean);
    if (urls.length > 10) throw new Error('You can add up to 10 promotion images');
    for (const value of urls) {
      if (value.length > 1000 || (!value.startsWith('/') && !/^https:\/\//i.test(value))) throw new Error('Each promotion image must be a secure https URL or a site-relative path');
    }
    result.popup_image_url = urls.join('\n');
  }
  if ('popup_button_url' in result) {
    const value = String(result.popup_button_url || '').trim();
    if (value && !value.startsWith('/') && !/^https:\/\//i.test(value)) throw new Error('popup_button_url must be a secure https URL or a site-relative path');
    result.popup_button_url = value.slice(0, 1000);
  }
  for (const key of ['popup_starts_at', 'popup_ends_at']) {
    if (key in result) {
      const value = String(result[key] || '').trim();
      if (!value) result[key] = null;
      else {
        const date = new Date(value);
        if (!Number.isFinite(date.getTime())) throw new Error(key + ' must be a valid date and time');
        result[key] = date.toISOString();
      }
    }
  }
  for (const key of ['popup_delay_seconds', 'popup_repeat_days', 'popup_max_per_day', 'flash_text_max_per_day']) {
    if (key in result) {
      const value = Number(result[key]);
      const min = key === 'popup_delay_seconds' || key === 'popup_repeat_days' ? 0 : 1;
      const max = key === 'popup_delay_seconds' ? 60 : key === 'popup_repeat_days' ? 30 : 10;
      if (!Number.isInteger(value) || value < min || value > max) throw new Error(key + ' must be between ' + min + ' and ' + max);
      result[key] = value;
    }
  }
  if ('popup_starts_at' in result && 'popup_ends_at' in result && result.popup_starts_at && result.popup_ends_at && Date.parse(result.popup_ends_at) <= Date.parse(result.popup_starts_at)) {
    throw new Error('Promotion end must be after its start');
  }
  for (const key of ['shipping_fee', 'free_shipping_from']) {
    if (key in result) {
      const value = Number(result[key]);
      if (!Number.isSafeInteger(value) || value < 0 || value > 100000000) throw new Error(key + ' must be a valid NGN amount');
      result[key] = value;
    }
  }
  for (const key of ['opay_account_name', 'palmpay_account_name']) {
    if (key in result) result[key] = String(result[key]).trim().slice(0, 120);
  }
  for (const key of ['opay_account_number', 'palmpay_account_number']) {
    if (key in result) {
      result[key] = String(result[key]).replace(/\s/g, '');
      if (result[key] && !/^\d{10,20}$/.test(result[key])) throw new Error(key + ' must contain 10–20 digits');
    }
  }
  if ('delivery_areas' in result) {
    if (!Array.isArray(result.delivery_areas) || result.delivery_areas.length > 1000) throw new Error('delivery_areas must be a list of up to 1,000 locations');
    const normalized = result.delivery_areas.map(area => {
      if (typeof area === 'string') {
        const parts = area.split(',');
        if (parts.length === 2) area = { city: parts[0], state: parts[1], fee: result.shipping_fee ?? 1500 };
      }
      if (!area || typeof area !== 'object' || Array.isArray(area)) throw new Error('Each delivery rate must include city, state and fee');
      const city = String(area.city || '').trim().replace(/\s+/g, ' ');
      const state = String(area.state || '').trim().replace(/\s+/g, ' ');
      const fee = Number(area.fee);
      if (!city || city.length > 60 || !state || state.length > 60 || !normalizeNigerianState(state)) throw new Error('Each delivery rate needs a valid Nigerian city and state');
      if (!Number.isSafeInteger(fee) || fee < 0 || fee > 100000000) throw new Error('Each delivery fee must be a valid NGN amount');
      return { city, state, fee };
    });
    const unique = new Map();
    normalized.forEach(area => {
      const key = (area.city + ',' + area.state).toLocaleLowerCase('en-NG');
      unique.set(key, area);
    });
    result.delivery_areas = Array.from(unique.values());
  }  return result;
}

module.exports = async function (req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  if (req.method === 'GET') {
    try {
      const response = await supa('/rest/v1/store_settings?id=eq.1&select=*', {}, true);
      if (!response.ok) throw new Error('Could not load store settings');
      const rows = await response.json();
      return json(res, 200, { settings: normalizeStoreSettings(rows[0]) });
    } catch (error) { return json(res, 500, { error: error.message || 'Store settings unavailable' }); }
  }
  if (req.method !== 'PUT' && req.method !== 'PATCH') return json(res, 405, { error: 'Method not allowed' });
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const updates = cleanSettings(body);
    if (!Object.keys(updates).length) return json(res, 400, { error: 'No valid settings supplied' });
    const paymentAccountKeys = ['opay_account_name', 'opay_account_number', 'palmpay_account_name', 'palmpay_account_number'];
    if (paymentAccountKeys.some(key => Object.prototype.hasOwnProperty.call(updates, key))) {
      const now = new Date();
      const pending = await supa('/rest/v1/orders?payment_provider=in.(opay,palmpay)&payment_status=eq.pending&status=eq.pending&payment_expires_at=gt.' + encodeURIComponent(now.toISOString()) + '&select=id&limit=1', {}, true);
      if (!pending.ok) throw new Error('Could not verify pending transfer orders. Payment account details were not changed.');
      if ((await pending.json()).length) return json(res, 409, { error: 'Payment account details cannot be changed while a customer transfer order is awaiting payment. Wait for the 20-minute payment window to expire or resolve the pending order first.' });
    }
    const response = await supa('/rest/v1/store_settings?id=eq.1', {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(Object.assign({}, updates, { updated_by: admin.user.id, updated_at: new Date().toISOString() }))
    }, true);
    if (!response.ok) throw new Error('Could not save store settings');
    const rows = await response.json();
    if (!rows.length) throw new Error('Store settings row is missing; apply the store settings migration first');
    return json(res, 200, { settings: normalizeStoreSettings(rows[0]) });
  } catch (error) { return json(res, 400, { error: error.message || 'Invalid store settings' }); }
};
