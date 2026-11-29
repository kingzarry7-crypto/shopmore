const { json, requireAdmin, supa } = require('../_supabase');
const { notifyAllCustomers } = require('../_promotion-notifications');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function parseCoupon(body, partial) {
  const source = body || {};
  const out = {};
  if (!partial || Object.prototype.hasOwnProperty.call(source, 'code')) {
    const code = String(source.code || '').trim().toUpperCase();
    if (!/^[A-Z0-9_-]{3,32}$/.test(code)) throw new Error('Coupon code must be 3–32 letters, numbers, hyphens or underscores');
    out.code = code;
  }
  if (!partial || Object.prototype.hasOwnProperty.call(source, 'discountType')) {
    const type = String(source.discountType || '');
    if (!['percentage', 'fixed'].includes(type)) throw new Error('Choose percentage or fixed discount');
    out.discount_type = type;
  }
  if (!partial || Object.prototype.hasOwnProperty.call(source, 'discountValue')) {
    const value = Number(source.discountValue);
    if (!Number.isFinite(value) || value <= 0) throw new Error('Discount value must be greater than zero');
    const type = out.discount_type || String(source.discountType || '');
    if (type === 'percentage' && value > 100) throw new Error('Percentage discount cannot exceed 100');
    out.discount_value = Math.round(value * 100) / 100;
  }
  if (!partial || Object.prototype.hasOwnProperty.call(source, 'minimumSubtotal')) {
    const minimum = Number(source.minimumSubtotal ?? 0);
    if (!Number.isFinite(minimum) || minimum < 0 || minimum > 1000000000) throw new Error('Minimum subtotal is invalid');
    out.minimum_subtotal = Math.round(minimum * 100) / 100;
  }
  if (!partial || Object.prototype.hasOwnProperty.call(source, 'maxRedemptions')) {
    const max = source.maxRedemptions === '' || source.maxRedemptions === null || source.maxRedemptions === undefined ? null : Number(source.maxRedemptions);
    if (max !== null && (!Number.isSafeInteger(max) || max < 1 || max > 10000000)) throw new Error('Maximum redemptions must be a positive whole number');
    out.max_redemptions = max;
  }
  if (!partial || Object.prototype.hasOwnProperty.call(source, 'perUserLimit')) {
    const limit = Number(source.perUserLimit ?? 1);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new Error('Per-customer limit must be between 1 and 100');
    out.per_user_limit = limit;
  }
  if (!partial || Object.prototype.hasOwnProperty.call(source, 'startsAt')) {
    const value = source.startsAt ? new Date(source.startsAt) : null;
    if (value && !Number.isFinite(value.getTime())) throw new Error('Start date is invalid');
    out.starts_at = value ? value.toISOString() : null;
  }
  if (!partial || Object.prototype.hasOwnProperty.call(source, 'endsAt')) {
    const value = source.endsAt ? new Date(source.endsAt) : null;
    if (value && !Number.isFinite(value.getTime())) throw new Error('End date is invalid');
    out.ends_at = value ? value.toISOString() : null;
  }
  if (!partial || Object.prototype.hasOwnProperty.call(source, 'active')) {
    if (source.active !== undefined && typeof source.active !== 'boolean') throw new Error('Active must be true or false');
    out.active = source.active !== false;
  }
  if (out.starts_at && out.ends_at && Date.parse(out.starts_at) >= Date.parse(out.ends_at)) {
    throw new Error('End date must be later than start date');
  }
  return out;
}

module.exports = async function (req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  try {
    if (req.method === 'GET') {
      const response = await supa('/rest/v1/discount_codes?select=id,code,discount_type,discount_value,minimum_subtotal,max_redemptions,per_user_limit,starts_at,ends_at,active,created_at,updated_at&order=created_at.desc&limit=200', {}, true);
      if (!response.ok) throw new Error('Could not load discount codes');
      const coupons = await response.json();
      const ids = coupons.map(coupon => coupon.id).filter(id => UUID.test(String(id)));
      const counts = new Map(ids.map(id => [id, 0]));
      if (ids.length) {
        const redemptions = await supa('/rest/v1/discount_redemptions?select=coupon_id,orders(payment_status,status)&coupon_id=in.(' + ids.join(',') + ')', {}, true);
        if (!redemptions.ok) throw new Error('Could not load coupon usage');
        for (const row of await redemptions.json()) if (counts.has(row.coupon_id) && row.orders && !['failed', 'refunded'].includes(row.orders.payment_status) && row.orders.status !== 'cancelled') counts.set(row.coupon_id, counts.get(row.coupon_id) + 1);
      }
      return json(res, 200, { coupons: coupons.map(coupon => ({ ...coupon, redemption_count: counts.get(coupon.id) || 0 })) });
    }
    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      const payload = parseCoupon(body, false);
      payload.created_by = admin.user.id;
      const response = await supa('/rest/v1/discount_codes', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(payload)
      }, true);
      if (!response.ok) throw new Error('Could not create coupon: ' + (await response.text()).slice(0, 200));
      const coupon = (await response.json())[0];
      let announcement = { notified: 0, pushSent: 0, pushConfigured: false };
      if (coupon && coupon.active) {
        const discount = coupon.discount_type === 'percentage'
          ? Number(coupon.discount_value) + '% off'
          : '₦' + Number(coupon.discount_value).toLocaleString('en-NG') + ' off';
        const timing = coupon.starts_at && Date.parse(coupon.starts_at) > Date.now()
          ? ' Starts ' + new Date(coupon.starts_at).toLocaleString('en-NG') + '.'
          : '';
        const expiry = coupon.ends_at ? ' Ends ' + new Date(coupon.ends_at).toLocaleString('en-NG') + '.' : '';
        try {
          announcement = await notifyAllCustomers({
            title: 'New discount: ' + coupon.code,
            body: 'Use code ' + coupon.code + ' for ' + discount + ' at ShopMore.' + timing + expiry,
            url: '/#/shop',
            tag: 'shopmore-coupon-' + coupon.id,
            createdBy: admin.user.id
          });
        } catch (notificationError) {
          console.warn('Coupon was created but customer announcements failed:', notificationError.message);
        }
      }
      return json(res, 201, { coupon, announcement });
    }
    if (req.method === 'PATCH') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      const id = String(body.id || '');
      if (!UUID.test(id)) throw new Error('A valid coupon identifier is required');
      const currentResponse = await supa('/rest/v1/discount_codes?id=eq.' + encodeURIComponent(id) + '&select=id,discount_type,discount_value,starts_at,ends_at', {}, true);
      if (!currentResponse.ok) throw new Error('Could not load coupon');
      const current = (await currentResponse.json())[0];
      if (!current) return json(res, 404, { error: 'Coupon not found' });
      const payload = parseCoupon(body, true);
      if (!Object.keys(payload).length) throw new Error('No coupon changes supplied');
      const nextType = payload.discount_type || current.discount_type;
      const nextValue = payload.discount_value === undefined ? Number(current.discount_value) : payload.discount_value;
      if (nextType === 'percentage' && nextValue > 100) throw new Error('Percentage discount cannot exceed 100');
      const nextStart = Object.prototype.hasOwnProperty.call(payload, 'starts_at') ? payload.starts_at : current.starts_at;
      const nextEnd = Object.prototype.hasOwnProperty.call(payload, 'ends_at') ? payload.ends_at : current.ends_at;
      if (nextStart && nextEnd && Date.parse(nextStart) >= Date.parse(nextEnd)) throw new Error('End date must be later than start date');
      const response = await supa('/rest/v1/discount_codes?id=eq.' + encodeURIComponent(id), {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ ...payload, updated_at: new Date().toISOString() })
      }, true);
      if (!response.ok) throw new Error('Could not update coupon: ' + (await response.text()).slice(0, 200));
      const rows = await response.json();
      if (!rows.length) return json(res, 404, { error: 'Coupon not found' });
      return json(res, 200, { coupon: rows[0] });
    }
    return json(res, 405, { error: 'Method not allowed' });
  } catch (error) {
    return json(res, 400, { error: error.message || 'Coupon action failed' });
  }
};
