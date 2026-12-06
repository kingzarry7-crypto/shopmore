'use strict';
const crypto = require('crypto');
const { json, requireUser, supa } = require('../../_supabase');
const { minorUnit, createSignature, opayEndpoint } = require('../../_b2b-opay');

function parseBody(req) {
  if (typeof req.body === 'string') return JSON.parse(req.body);
  return req.body || {};
}
function makeReference() {
  return ('SMB2B' + Date.now().toString(36).toUpperCase() + crypto.randomBytes(7).toString('hex').toUpperCase()).slice(0, 32);
}
function actionUrl(action) {
  if (typeof action === 'string') return /^https:\/\//i.test(action) ? action : '';
  if (!action || typeof action !== 'object') return '';
  const candidate = action.url || action.redirectUrl || action.cashierUrl || action.paymentUrl;
  return typeof candidate === 'string' && /^https:\/\//i.test(candidate) ? candidate : '';
}
async function startOrderPayment(session, orderId) {
  const lookup = await supa('/rest/v1/supplier_b2b_orders?id=eq.' + encodeURIComponent(orderId) +
    '&buyer_user_id=eq.' + encodeURIComponent(session.user.id) +
    '&select=id,status,payment_status,payment_provider,payment_reference,opay_order_no,subtotal,currency,supplier_id&limit=1', {}, true);
  if (!lookup.ok) throw new Error('Could not load the wholesale order');
  const order = (await lookup.json())[0];
  if (!order) throw new Error('Wholesale order not found');
  if (order.payment_status === 'paid') throw new Error('This wholesale order is already paid');
  if (order.status !== 'accepted' || !['not_started','pending'].includes(order.payment_status)) {
    throw new Error('The supplier must accept the order before payment can start');
  }
  if (String(order.currency).toUpperCase() !== 'NGN') throw new Error('Only NGN B2B payments are currently supported');
  if (order.payment_reference && order.payment_provider !== 'opay') {
    throw new Error('This order already has a different payment method assigned');
  }
  let reference = order.payment_reference;
  if (!reference) {
    reference = makeReference();
    const claimed = await supa('/rest/v1/supplier_b2b_orders?id=eq.' + encodeURIComponent(order.id) +
      '&buyer_user_id=eq.' + encodeURIComponent(session.user.id) +
      '&status=eq.accepted&payment_status=in.(not_started,pending)&payment_reference=is.null', {
        method: 'PATCH', headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ payment_provider: 'opay', payment_status: 'pending', payment_reference: reference })
      }, true);
    if (!claimed.ok) throw new Error('Could not reserve this B2B payment reference');
    const rows = await claimed.json();
    if (!rows.length) throw new Error('A payment session is already being created. Refresh the order before trying again.');
  }
  return {
    reference,
    amount: Number(order.subtotal),
    orderNo: order.opay_order_no || null,
    productName: 'ShopMore wholesale order',
    description: 'Payment for ShopMore wholesale order ' + order.id,
    orderId: order.id,
    returnPath: '/wholesale.html?payment=return&order=' + encodeURIComponent(order.id)
  };
}
async function startSubscriptionPayment(session) {
  const sellerLookup = await supa('/rest/v1/seller_accounts?user_id=eq.' + encodeURIComponent(session.user.id) +
    '&select=user_id,business_name,contact_phone,selected_plan_id,subscription_status,current_period_end,verification_status,seller_status&limit=1', {}, true);
  if (!sellerLookup.ok) throw new Error('Could not load your supplier account');
  const seller = (await sellerLookup.json())[0];
  if (!seller) throw new Error('Submit a supplier application before paying for a plan');
  if (!seller.selected_plan_id) throw new Error('Select a supplier subscription plan first');
  if (seller.subscription_status === 'active' && seller.current_period_end && Date.parse(seller.current_period_end) > Date.now()) {
    throw new Error('Your supplier subscription is already active');
  }
  const planLookup = await supa('/rest/v1/supplier_subscription_plans?id=eq.' + encodeURIComponent(seller.selected_plan_id) +
    '&active=eq.true&select=id,name,monthly_fee,billing_interval,requires_sales_contact&limit=1', {}, true);
  if (!planLookup.ok) throw new Error('Could not load the selected supplier plan');
  const plan = (await planLookup.json())[0];
  if (!plan || plan.requires_sales_contact || plan.monthly_fee == null || Number(plan.monthly_fee) <= 0 || plan.billing_interval !== 'monthly') {
    throw new Error('This supplier plan requires a ShopMore sales representative');
  }
  const pending = await supa('/rest/v1/supplier_subscription_invoices?supplier_id=eq.' + encodeURIComponent(session.user.id) +
    '&plan_id=eq.' + encodeURIComponent(plan.id) + '&status=eq.pending&expires_at=gt.' + encodeURIComponent(new Date().toISOString()) +
    '&select=id,provider_reference,opay_order_no,amount,expires_at&order=created_at.desc&limit=1', {}, true);
  if (!pending.ok) throw new Error('Could not check existing supplier invoices');
  let invoice = (await pending.json())[0];
  if (invoice && Number(invoice.amount) !== Number(plan.monthly_fee)) invoice = null;
  if (!invoice) {
    const reference = makeReference();
    const expiresAt = new Date(Date.now() + Math.max(5, Math.min(60, Number(process.env.B2B_OPAY_EXPIRE_MINUTES || 30))) * 60000).toISOString();
    const created = await supa('/rest/v1/supplier_subscription_invoices', {
      method: 'POST', headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        supplier_id: session.user.id,
        plan_id: plan.id,
        provider: 'opay',
        provider_reference: reference,
        amount: Number(plan.monthly_fee),
        currency: 'NGN',
        status: 'pending',
        expires_at: expiresAt
      })
    }, true);
    if (!created.ok) throw new Error('Could not create the supplier subscription invoice');
    invoice = (await created.json())[0];
  }
  return {
    reference: invoice.provider_reference,
    amount: Number(invoice.amount),
    orderNo: invoice.opay_order_no || null,
    invoiceId: invoice.id,
    productName: 'ShopMore supplier ' + plan.name + ' subscription',
    description: 'Monthly supplier subscription for ' + String(seller.business_name || 'ShopMore supplier'),
    returnPath: '/supplier-orders.html?subscription=return&invoice=' + encodeURIComponent(invoice.id)
  };
}

module.exports = async function(req, res) {
  const session = await requireUser(req, res);
  if (!session) return;
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
  try {
    const secret = process.env.B2B_OPAY_PRIVATE_KEY, merchant = process.env.B2B_OPAY_MERCHANT_ID;
    if (String(process.env.B2B_OPAY_ENABLED || '').toLowerCase() !== 'true') return json(res, 503, { error: 'B2B OPay payments are not enabled yet' });
    if (!secret || !merchant || !process.env.B2B_OPAY_CREATE_URL || !process.env.B2B_OPAY_STATUS_URL) return json(res, 503, { error: 'B2B OPay sandbox credentials and endpoints are not configured' });
    const endpoint = opayEndpoint(process.env.B2B_OPAY_CREATE_URL);
    opayEndpoint(process.env.B2B_OPAY_STATUS_URL);
    const body = parseBody(req);
    const type = String(body.type || '');
    if (!['order','subscription'].includes(type)) return json(res, 400, { error: 'Choose an order or subscription payment' });
    const details = type === 'order'
      ? await startOrderPayment(session, String(body.orderId || '').trim())
      : await startSubscriptionPayment(session);
    if (!Number.isFinite(details.amount) || details.amount <= 0) throw new Error('The payable amount is invalid');
    const amountTotal = Math.round(details.amount * minorUnit());
    if (!Number.isSafeInteger(amountTotal) || amountTotal <= 0) throw new Error('The payable amount is outside OPay limits');
    const origin = String(process.env.SITE_URL || ('https://' + req.headers.host)).replace(/\/$/, '');
    const expires = Math.max(5, Math.min(60, Number(process.env.B2B_OPAY_EXPIRE_MINUTES || 30)));
    const payload = {
      country: process.env.B2B_OPAY_COUNTRY || 'NG',
      reference: details.reference,
      amount: { currency: 'NGN', total: amountTotal },
      callbackUrl: origin + '/api/b2b/opay/callback',
      returnUrl: origin + details.returnPath,
      product: { name: details.productName, description: details.description },
      userInfo: {
        userName: String(session.profile && session.profile.full_name || session.user.email || 'ShopMore buyer').slice(0, 100),
        userMobile: String(session.profile && session.profile.phone || '').replace(/\D/g, '').slice(0, 20),
        userEmail: String(session.user.email || '')
      },
      expireAt: expires,
      payMethod: process.env.B2B_OPAY_PAY_METHOD || 'OpayWalletNgQR'
    };
    const signature = createSignature(payload, secret);
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + signature, MerchantId: merchant },
      body: JSON.stringify(payload)
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || String(result.code) !== '00000') throw new Error(result.message || 'OPay could not create the B2B payment session');
    const data = result.data || {};
    if (type === 'order' && data.orderNo) {
      await supa('/rest/v1/supplier_b2b_orders?payment_reference=eq.' + encodeURIComponent(details.reference), {
        method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ opay_order_no: String(data.orderNo) })
      }, true);
    }
    if (type === 'subscription' && data.orderNo) {
      await supa('/rest/v1/supplier_subscription_invoices?provider_reference=eq.' + encodeURIComponent(details.reference), {
        method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ opay_order_no: String(data.orderNo) })
      }, true);
    }
    const action = data.nextAction || data.action || null;
    return json(res, 200, {
      type,
      orderId: details.orderId || null,
      invoiceId: details.invoiceId || null,
      reference: details.reference,
      amount: details.amount,
      currency: 'NGN',
      status: data.status || 'PENDING',
      action,
      paymentUrl: actionUrl(action) || data.cashierUrl || data.paymentUrl || data.url || null,
      message: 'Payment session created. ShopMore will only confirm payment after OPay server verification.'
    });
  } catch (error) {
    return json(res, 400, { error: error.message || 'Could not start the B2B OPay payment' });
  }
};
