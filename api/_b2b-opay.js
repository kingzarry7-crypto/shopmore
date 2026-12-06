'use strict';
const crypto = require('crypto');
const { supa } = require('./_supabase');

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    return Object.keys(value).sort().reduce((out, key) => { out[key] = stable(value[key]); return out; }, {});
  }
  return value;
}
function timingSafeHexEqual(a, b) {
  const left = String(a || '').toLowerCase(), right = String(b || '').toLowerCase();
  if (!/^[a-f0-9]{128}$/.test(left) || !/^[a-f0-9]{128}$/.test(right)) return false;
  return crypto.timingSafeEqual(Buffer.from(left, 'hex'), Buffer.from(right, 'hex'));
}
function truthyProviderFlag(value) {
  return value === true || value === 1 || ['true', '1', 't', 'yes'].includes(String(value || '').trim().toLowerCase());
}
function callbackSignature(payload, secret) {
  const text = `{Amount:"${payload.amount || ''}",Currency:"${payload.currency || ''}",Reference:"${payload.reference || ''}",Refunded:${truthyProviderFlag(payload.refunded) ? 't' : 'f'},Status:"${payload.status || ''}",Timestamp:"${payload.timestamp || ''}",Token:"${payload.token || ''}",TransactionID:"${payload.transactionId || ''}"}`;
  return crypto.createHmac('sha3-512', secret).update(text).digest('hex');
}
function createSignature(payload, secret) {
  return crypto.createHmac('sha512', secret).update(JSON.stringify(stable(payload))).digest('hex');
}
function statusSignature(payload, secret) {
  return crypto.createHmac('sha512', secret).update(JSON.stringify(stable(payload))).digest('hex');
}
function opayEndpoint(value) {
  let parsed;
  try { parsed = new URL(String(value || '')); } catch (_) { throw new Error('B2B OPay endpoint is invalid'); }
  const allowedPaths = ['/api/v1/international/payment/create', '/api/v1/international/cashier/status', '/api/v1/international/payment/close'];
  if (parsed.protocol !== 'https:' || !['testapi.opaycheckout.com', 'liveapi.opaycheckout.com'].includes(parsed.hostname) ||
      parsed.username || parsed.password || parsed.port || parsed.search || parsed.hash || !allowedPaths.includes(parsed.pathname)) {
    throw new Error('B2B OPay endpoint must use an approved HTTPS OPay endpoint');
  }
  return parsed.toString();
}
function opayCloseEndpoint() {
  const endpoint = new URL(opayEndpoint(process.env.B2B_OPAY_CREATE_URL));
  endpoint.pathname = '/api/v1/international/payment/close';
  endpoint.search = '';
  endpoint.hash = '';
  return opayEndpoint(endpoint.toString());
}
function opayQrCode(value) {
  if (typeof value !== 'string' || !value.trim()) throw new Error('OPay did not return a QR code');
  let parsed;
  try { parsed = new URL(value); } catch (_) { throw new Error('OPay returned an invalid QR code URL'); }
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'qrm.operapay.com' || parsed.username || parsed.password || parsed.port) {
    throw new Error('OPay returned a QR code from an unapproved host');
  }
  return parsed.toString();
}
function b2bPaymentsConfigured() {
  if (!process.env.B2B_OPAY_PRIVATE_KEY || !process.env.B2B_OPAY_MERCHANT_ID) return false;
  try {
    const createHost = new URL(opayEndpoint(process.env.B2B_OPAY_CREATE_URL)).hostname;
    const statusHost = new URL(opayEndpoint(process.env.B2B_OPAY_STATUS_URL)).hostname;
    opayCloseEndpoint();
    const payMethod = String(process.env.B2B_OPAY_PAY_METHOD || 'OpayWalletNgQR');
    return createHost === statusHost && payMethod === 'OpayWalletNgQR' &&
      String(process.env.B2B_OPAY_COUNTRY || 'NG') === 'NG' && minorUnit() === 100;
  } catch (_) { return false; }
}
function b2bPaymentsEnabled() {
  return String(process.env.B2B_OPAY_ENABLED || '').toLowerCase() === 'true' && b2bPaymentsConfigured();
}
function minorUnit() {
  const value = Number(process.env.B2B_OPAY_MINOR_UNIT || 100);
  if (!Number.isSafeInteger(value) || value < 1) throw new Error('OPAY_MINOR_UNIT must be a positive integer');
  return value;
}
function paidAt(value) {
  const parsed = value ? new Date(value) : new Date();
  if (!Number.isFinite(parsed.getTime()) || parsed.getTime() > Date.now() + 5 * 60 * 1000) return new Date().toISOString();
  return parsed.toISOString();
}
async function queryPaymentStatus(reference, orderNo) {
  const secret = process.env.B2B_OPAY_PRIVATE_KEY, merchant = process.env.B2B_OPAY_MERCHANT_ID;
  if (!secret || !merchant) throw new Error('OPay is not configured');
  // OPay accepts exactly one lookup key: merchant reference OR OPay orderNo.
  // ShopMore always has the merchant reference; verify the returned orderNo below.
  const payload = { country: process.env.B2B_OPAY_COUNTRY || 'NG', reference };
  const endpoint = opayEndpoint(process.env.B2B_OPAY_STATUS_URL);
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: 'Bearer ' + statusSignature(payload, secret), MerchantId: merchant },
    body: JSON.stringify(payload)
  });
  const result = await response.json().catch(() => ({}));
  if (['02006', '00012', '02812'].includes(String(result.code))) return { reference: String(reference), notFound: true, status: 'NOT_FOUND' };
  if (!response.ok || String(result.code) !== '00000') throw new Error(result.message || 'Could not verify payment with OPay');
  const data = result.data || {};
  if (String(data.reference || '') !== String(reference)) throw new Error('OPay status reference does not match the requested payment');
  if (orderNo && String(data.orderNo || '') !== String(orderNo)) throw new Error('OPay status order number does not match the requested payment');
  return data;
}
async function closePayment(reference) {
  const secret = process.env.B2B_OPAY_PRIVATE_KEY, merchant = process.env.B2B_OPAY_MERCHANT_ID;
  if (!secret || !merchant) throw new Error('OPay is not configured');
  const payload = { country: 'NG', reference: String(reference) };
  const endpoint = opayCloseEndpoint();
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: 'Bearer ' + statusSignature(payload, secret), MerchantId: merchant },
    body: JSON.stringify(payload)
  });
  const result = await response.json().catch(() => ({}));
  if (['02006', '00012', '02812'].includes(String(result.code))) return { status: 'NOT_FOUND', data: null };
  if (!response.ok || String(result.code) !== '00000') throw new Error(result.message || 'OPay could not close the unpaid payment session');
  const data = result.data || {};
  if (String(data.reference || '') !== String(reference)) throw new Error('OPay close response reference does not match the payment');
  if (String(data.orderStatus || '').toUpperCase() === 'SUCCESS') return { status: 'SUCCESS', data };
  const status = String(data.orderStatus || '').toUpperCase();
  if (!['CLOSE', 'FAIL'].includes(status)) throw new Error('OPay did not confirm that the payment session was closed');
  return { status, data };
}
async function closeUnpaidPayment(reference, orderNo) {
  const current = await queryPaymentStatus(reference, orderNo);
  let status = String(current.status || '').toUpperCase();
  if (current.notFound) return { status: 'NOT_FOUND', data: current };
  if (status === 'SUCCESS') return { status, data: current };
  if (['CLOSE', 'FAIL'].includes(status)) return { status, data: current };
  const closed = await closePayment(reference);
  if (closed.status === 'SUCCESS') {
    const verified = await queryPaymentStatus(reference, orderNo);
    if (String(verified.status || '').toUpperCase() !== 'SUCCESS') throw new Error('OPay reported a completed payment while closing; final status needs review');
    return { status: 'SUCCESS', data: verified };
  }
  if (['CLOSE', 'FAIL', 'NOT_FOUND'].includes(closed.status)) return closed;
  throw new Error('OPay did not confirm that the payment session was closed');
}
async function applyVerifiedPayment(reference, data, trustedTransactionTime) {
  const status = String(data.status || '').toUpperCase();
  if (truthyProviderFlag(data.refunded) || truthyProviderFlag(data.isVoided)) throw new Error('OPay refunded or voided payments cannot be applied');
  if (status !== 'SUCCESS') return { applied: false, paid: false, status: status || 'PENDING' };
  const currency = String((data.amount && data.amount.currency) || data.currency || '').toUpperCase();
  const minor = Number(data.amount && data.amount.total != null ? data.amount.total : data.amount);
  if (currency !== 'NGN' || !Number.isSafeInteger(minor) || minor <= 0) {
    throw new Error('OPay payment currency or amount is invalid');
  }
  const amount = minor / minorUnit();
  const minorPrecision = Math.round(amount * 100);
  if (!Number.isSafeInteger(minorPrecision) || Math.abs(amount - minorPrecision / 100) > 1e-9) throw new Error('OPay payment amount precision is invalid');
  const timestamp = paidAt(trustedTransactionTime || data.paidAt || data.updateTime || data.updated_at);
  const orderLookup = await supa('/rest/v1/supplier_b2b_orders?payment_reference=eq.' + encodeURIComponent(reference) + '&payment_provider=eq.opay&select=id,subtotal,currency,payment_status,status&limit=1', {}, true);
  if (!orderLookup.ok) throw new Error('Could not locate the B2B order for this OPay payment');
  const orders = await orderLookup.json();
  if (orders.length) {
    const order = orders[0];
    if (Number(order.subtotal) !== amount || String(order.currency).toUpperCase() !== 'NGN') throw new Error('OPay amount does not match the B2B order');
    const applied = await supa('/rest/v1/rpc/confirm_supplier_b2b_order_payment', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        p_order_id: order.id,
        p_provider: 'opay',
        p_provider_reference: reference,
        p_paid_amount: amount,
        p_paid_at: timestamp
      })
    }, true);
    if (!applied.ok) throw new Error('Could not apply verified B2B order payment: ' + (await applied.text()).slice(0, 250));
    const result = await applied.json().catch(() => ({}));
    return { applied: result.applied === true, paid: true, type: 'b2b_order', orderId: order.id, result };
  }

  const invoiceLookup = await supa('/rest/v1/supplier_subscription_invoices?provider_reference=eq.' + encodeURIComponent(reference) + '&select=id,amount,currency,status&limit=1', {}, true);
  if (!invoiceLookup.ok) throw new Error('Could not locate the supplier subscription invoice');
  const invoices = await invoiceLookup.json();
  if (!invoices.length) throw new Error('Unknown ShopMore B2B OPay reference');
  if (Number(invoices[0].amount) !== amount || String(invoices[0].currency).toUpperCase() !== 'NGN') throw new Error('OPay amount does not match the supplier subscription invoice');
  const applied = await supa('/rest/v1/rpc/apply_supplier_subscription_opay_payment', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      p_provider_reference: reference,
      p_paid_amount: amount,
      p_currency: currency,
      p_paid_at: timestamp,
      p_transaction_id: String(data.transactionId || data.orderNo || '')
    })
  }, true);
  if (!applied.ok) throw new Error('Could not apply verified supplier subscription payment: ' + (await applied.text()).slice(0, 250));
  const result = await applied.json().catch(() => ({}));
  return { applied: result.applied === true, paid: true, type: 'supplier_subscription', result };
}

module.exports = { callbackSignature, timingSafeHexEqual, createSignature, queryPaymentStatus, closePayment, closeUnpaidPayment, applyVerifiedPayment, minorUnit, b2bPaymentsConfigured, b2bPaymentsEnabled, opayEndpoint, opayQrCode, opayCloseEndpoint, truthyProviderFlag };
