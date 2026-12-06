'use strict';
const { json, supa } = require('../../_supabase');
const { callbackSignature, timingSafeHexEqual, queryPaymentStatus, applyVerifiedPayment, b2bPaymentsConfigured, truthyProviderFlag } = require('../../_b2b-opay');

function parseBody(req) {
  if (typeof req.body === 'string') return JSON.parse(req.body);
  return req.body || {};
}

module.exports = async function(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
  try {
    const secret = process.env.B2B_OPAY_PRIVATE_KEY;
    if (!b2bPaymentsConfigured()) return json(res, 503, { error: 'B2B OPay callback reconciliation is not configured' });
    if (!secret) return json(res, 503, { error: 'OPay is not configured' });
    const body = parseBody(req);
    const payload = body.payload || {};
    const supplied = String(body.sha512 || '').toLowerCase();
    const expected = callbackSignature(payload, secret);
    if (!timingSafeHexEqual(expected, supplied)) return json(res, 401, { error: 'Invalid OPay callback signature' });
    const reference = String(payload.reference || '').trim();
    if (!reference) return json(res, 400, { error: 'Missing OPay reference' });
    if (String(payload.status || '').toUpperCase() !== 'SUCCESS' || truthyProviderFlag(payload.refunded)) {
      return json(res, 200, { ok: true, ignored: true, status: String(payload.status || 'UNKNOWN').toUpperCase() });
    }

    // Do not trust a callback alone: independently query OPay's payment-status API.
    const lookup = await supa('/rest/v1/supplier_b2b_orders?payment_reference=eq.' + encodeURIComponent(reference) +
      '&payment_provider=eq.opay&select=opay_order_no&limit=1', {}, true);
    if (!lookup.ok) throw new Error('Could not locate the B2B payment');
    let orderNo = (await lookup.json())[0]?.opay_order_no || '';
    if (!orderNo) {
      const invoice = await supa('/rest/v1/supplier_subscription_invoices?provider_reference=eq.' +
        encodeURIComponent(reference) + '&select=opay_order_no&limit=1', {}, true);
      if (!invoice.ok) throw new Error('Could not locate the supplier subscription payment');
      orderNo = (await invoice.json())[0]?.opay_order_no || '';
    }
    const verified = await queryPaymentStatus(reference, orderNo);
    if (String(verified.status || '').toUpperCase() !== 'SUCCESS') return json(res, 200, { ok: true, ignored: true, status: verified.status || 'PENDING' });
    const transactionTime = String(payload.timestamp || '');
    const transactionDate = new Date(transactionTime);
    if (!transactionTime || !Number.isFinite(transactionDate.getTime()) || transactionDate.getTime() > Date.now() + 5 * 60 * 1000) {
      return json(res, 400, { error: 'OPay callback transaction timestamp is invalid' });
    }
    const applied = await applyVerifiedPayment(reference, verified, transactionTime);
    return json(res, 200, { ok: true, paid: applied.paid === true, type: applied.type || null });
  } catch (error) {
    return json(res, 500, { error: error.message || 'OPay callback processing failed' });
  }
};
