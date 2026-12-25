'use strict';

const crypto = require('crypto');
const { json, supa } = require('../_supabase');

function safeEqual(left, right) {
  const a = Buffer.from(String(left || ''), 'utf8');
  const b = Buffer.from(String(right || ''), 'utf8');
  return a.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
}

function asDate(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return null;
  const date = new Date(number);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

module.exports = async function(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
  const expected = String(process.env.REVENUECAT_WEBHOOK_AUTHORIZATION || '');
  if (!expected) return json(res, 503, { error: 'RevenueCat webhook is not configured' });
  const authorization = String(req.headers.authorization || '');
  if (!safeEqual(authorization, expected)) return json(res, 401, { error: 'Invalid RevenueCat webhook authorization' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const event = body.event || {};
    const eventId = String(event.id || '').trim();
    const eventType = String(event.type || '').trim().toUpperCase();
    const appUserId = String(event.app_user_id || '').trim();
    const productId = String(event.product_id || '').trim();
    const originalTransactionId = String(event.original_transaction_id || event.transaction_id || '').trim();
    if (!eventId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(appUserId)) {
      return json(res, 400, { error: 'RevenueCat event ID and ShopMore app user UUID are required' });
    }

    const plans = {
      [String(process.env.REVENUECAT_STARTER_PRODUCT_ID || '')]: 'starter',
      [String(process.env.REVENUECAT_PROFESSIONAL_PRODUCT_ID || '')]: 'professional'
    };
    const planId = productId && plans[productId] ? plans[productId] : null;
    const needsPlan = ['INITIAL_PURCHASE','RENEWAL','PRODUCT_CHANGE','UNCANCELLATION'].includes(eventType);
    if (needsPlan && !planId) return json(res, 400, { error: 'RevenueCat product is not mapped to a ShopMore seller plan' });
    if (!originalTransactionId) return json(res, 400, { error: 'RevenueCat original transaction ID is required' });

    const response = await supa('/rest/v1/rpc/apply_revenuecat_supplier_event', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        p_event_id: eventId,
        p_seller_id: appUserId,
        p_event_type: eventType,
        p_product_id: productId || null,
        p_plan_id: planId,
        p_original_transaction_id: originalTransactionId,
        p_event_timestamp: asDate(event.event_timestamp_ms),
        p_expiration_at: asDate(event.expiration_at_ms),
        p_purchased_at: asDate(event.purchased_at_ms)
      })
    }, true);
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 300);
      throw new Error(detail || 'Could not apply RevenueCat supplier subscription event');
    }
    return json(res, 200, await response.json());
  } catch (error) {
    return json(res, 400, { error: error.message || 'RevenueCat webhook processing failed' });
  }
};
