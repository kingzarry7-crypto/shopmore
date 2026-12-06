'use strict';
const crypto = require('crypto');
const { json, requireUser, supa } = require('../../_supabase');
const { minorUnit, createSignature, opayEndpoint, opayQrCode, b2bPaymentsEnabled, closeUnpaidPayment, applyVerifiedPayment } = require('../../_b2b-opay');

function parseBody(req) {
  if (typeof req.body === 'string') return JSON.parse(req.body);
  return req.body || {};
}
function makeReference() {
  return ('SMB2B' + Date.now().toString(36).toUpperCase() + crypto.randomBytes(7).toString('hex').toUpperCase()).slice(0, 32);
}
function siteOrigin() {
  let parsed;
  try { parsed = new URL(String(process.env.SITE_URL || 'https://shopmore.best')); }
  catch (_) { throw new Error('ShopMore public site URL is invalid'); }
  if (parsed.protocol !== 'https:' || !['shopmore.best', 'www.shopmore.best'].includes(parsed.hostname) ||
      parsed.username || parsed.password || parsed.port || (parsed.pathname !== '/' && parsed.pathname !== '') || parsed.search || parsed.hash) {
    throw new Error('ShopMore public site URL must use https://shopmore.best');
  }
  return parsed.origin;
}
async function startOrderPayment(session, orderId) {
  const lookup = await supa('/rest/v1/supplier_b2b_orders?id=eq.' + encodeURIComponent(orderId) +
    '&buyer_user_id=eq.' + encodeURIComponent(session.user.id) +
    '&select=id,status,payment_status,payment_provider,payment_reference,opay_order_no,opay_qr_code,opay_expires_at,subtotal,currency,supplier_id&limit=1', {}, true);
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
  if (reference) {
    const expiresAt = Date.parse(order.opay_expires_at || '');
    const sessionIsLive = Number.isFinite(expiresAt) && expiresAt > Date.now();
    if (sessionIsLive && order.opay_order_no && order.opay_qr_code) {
      return {
        reference, amount: Number(order.subtotal), orderNo: order.opay_order_no,
        orderId: order.id, existingAction: { actionType: 'SCAN_QR_CODE', qrCode: opayQrCode(order.opay_qr_code) }
      };
    }
    const closed = await closeUnpaidPayment(reference, order.opay_order_no || null);
    if (closed.status === 'SUCCESS') {
      await applyVerifiedPayment(reference, closed.data);
      throw new Error('Your existing OPay payment has been verified. Refresh the order; do not pay again.');
    }
    if (!['CLOSE','FAIL','NOT_FOUND'].includes(closed.status)) {
      throw new Error('OPay has not confirmed that the previous order payment is closed. Do not create another payment.');
    }
    const reset = await supa('/rest/v1/supplier_b2b_orders?id=eq.' + encodeURIComponent(order.id) +
      '&buyer_user_id=eq.' + encodeURIComponent(session.user.id) +
      '&status=eq.accepted&payment_status=eq.pending&payment_reference=eq.' + encodeURIComponent(reference), {
        method: 'PATCH', headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          payment_provider: null, payment_status: 'not_started', payment_reference: null,
          opay_order_no: null, opay_qr_code: null, opay_expires_at: null
        })
      }, true);
    if (!reset.ok) throw new Error('OPay closed the previous session but ShopMore could not reset the order payment record.');
    const resetRows = await reset.json().catch(() => []);
    if (!resetRows.length) throw new Error('The order payment changed while the previous session was closing. Refresh the order before trying again.');
    reference = null;
  }
  if (!reference) {
    reference = makeReference();
    const expiresAt = new Date(Date.now() + Math.max(5, Math.min(60, Number(process.env.B2B_OPAY_EXPIRE_MINUTES || 30))) * 60000).toISOString();
    const claimed = await supa('/rest/v1/supplier_b2b_orders?id=eq.' + encodeURIComponent(order.id) +
      '&buyer_user_id=eq.' + encodeURIComponent(session.user.id) +
      '&status=eq.accepted&payment_status=in.(not_started,pending)&payment_reference=is.null', {
        method: 'PATCH', headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          payment_provider: 'opay', payment_status: 'pending',
          payment_reference: reference, opay_expires_at: expiresAt
        })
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
    orderId: order.id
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
  const allPending = await supa('/rest/v1/supplier_subscription_invoices?supplier_id=eq.' + encodeURIComponent(session.user.id) +
    '&status=eq.pending&select=id,plan_id,provider_reference,opay_order_no,opay_qr_code,amount,expires_at,created_at&order=created_at.asc&limit=100', {}, true);
  if (!allPending.ok) throw new Error('Could not check existing supplier invoices');
  const pendingInvoices = await allPending.json();
  const invoiceNowMs = Date.now();
  const usableInvoices = [];
  for (const pendingInvoice of pendingInvoices) {
    const samePlan = String(pendingInvoice.plan_id) === String(plan.id);
    const sameAmount = Number(pendingInvoice.amount) === Number(plan.monthly_fee);
    const expiresAtMs = Date.parse(pendingInvoice.expires_at || '');
    const isExpired = !Number.isFinite(expiresAtMs) || expiresAtMs <= invoiceNowMs;
    if (samePlan && sameAmount && !isExpired) {
      usableInvoices.push(pendingInvoice);
      continue;
    }
    // A session whose QR was not safely persisted may still be in the middle
    // of creation (or may be untracked after an upstream timeout). Never issue
    // a replacement until its provider state can be conclusively reconciled.
    if (!pendingInvoice.opay_order_no || !pendingInvoice.opay_qr_code) {
      throw new Error('An older supplier payment session is not fully recorded. ShopMore must reconcile it before a replacement invoice can be created.');
    }
    const closed = await closeUnpaidPayment(pendingInvoice.provider_reference, pendingInvoice.opay_order_no);
    if (closed.status === 'SUCCESS') {
      if (!samePlan || !sameAmount) {
        throw new Error('An earlier supplier payment for a previous plan or price has completed. Contact ShopMore support before changing or paying for another plan.');
      }
      await applyVerifiedPayment(pendingInvoice.provider_reference, closed.data);
      throw new Error('Your existing supplier subscription payment has been verified. Refresh the page; do not pay again.');
    }
    if (!['CLOSE','FAIL','NOT_FOUND'].includes(closed.status)) {
      throw new Error('OPay has not confirmed that the earlier payment is closed. No replacement invoice was created.');
    }
    const nextStatus = closed.status === 'FAIL' ? 'failed' : 'expired';
    const closedInvoice = await supa('/rest/v1/supplier_subscription_invoices?id=eq.' + encodeURIComponent(pendingInvoice.id) +
      '&status=eq.pending', {
        method: 'PATCH', headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ status: nextStatus })
      }, true);
    if (!closedInvoice.ok) throw new Error('OPay closed the old session but ShopMore could not update its invoice record.');
    const closedRows = await closedInvoice.json().catch(() => []);
    if (!closedRows.length) {
      const verify = await supa('/rest/v1/supplier_subscription_invoices?id=eq.' + encodeURIComponent(pendingInvoice.id) +
        '&select=status&limit=1', {}, true);
      if (!verify.ok) throw new Error('Could not verify the old supplier invoice state.');
      const state = (await verify.json())[0];
      if (!state || state.status === 'pending') throw new Error('The earlier supplier invoice could not be safely closed in ShopMore.');
      if (state.status === 'successful') throw new Error('Your existing supplier subscription payment has been verified. Refresh the page; do not pay again.');
    }
  }
  const activeInvoice = usableInvoices
    .filter(item => Number(item.amount) === Number(plan.monthly_fee))
    .sort((a,b) => Date.parse(b.created_at || 0) - Date.parse(a.created_at || 0))[0] || null;
  const pending = await supa('/rest/v1/supplier_subscription_invoices?supplier_id=eq.' + encodeURIComponent(session.user.id) +
    '&plan_id=eq.' + encodeURIComponent(plan.id) + '&status=eq.pending&expires_at=gt.' + encodeURIComponent(new Date().toISOString()) +
    '&select=id,provider_reference,opay_order_no,opay_qr_code,amount,expires_at&order=created_at.desc&limit=1', {}, true);
  if (!pending.ok) throw new Error('Could not check existing supplier invoices');
  const invoiceRows = await pending.json();
  let invoice = activeInvoice || invoiceRows[0] || null;
  if (invoice && Number(invoice.amount) !== Number(plan.monthly_fee)) invoice = null;
  if (invoice && invoice.opay_order_no && invoice.opay_qr_code) {
    return {
      reference: invoice.provider_reference, amount: Number(invoice.amount), orderNo: invoice.opay_order_no,
      invoiceId: invoice.id, existingAction: { actionType: 'SCAN_QR_CODE', qrCode: opayQrCode(invoice.opay_qr_code) }
    };
  }
  if (invoice && invoice.provider_reference) throw new Error('An OPay session is already reserved for this supplier invoice. Do not pay again; refresh shortly or contact ShopMore support.');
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
    productName: 'ShopMore supplier ' + plan.name + ' subscription'
  };
}

module.exports = async function(req, res) {
  const session = await requireUser(req, res);
  if (!session) return;
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
  try {
    const secret = process.env.B2B_OPAY_PRIVATE_KEY, merchant = process.env.B2B_OPAY_MERCHANT_ID;
    if (!b2bPaymentsEnabled() || !secret || !merchant) return json(res, 503, { error: 'B2B OPay is disabled or its private sandbox configuration is incomplete' });
    const endpoint = opayEndpoint(process.env.B2B_OPAY_CREATE_URL);
    const statusEndpoint = opayEndpoint(process.env.B2B_OPAY_STATUS_URL);
    if (new URL(endpoint).hostname !== new URL(statusEndpoint).hostname) throw new Error('B2B OPay create and status URLs must use the same environment');
    if (String(process.env.B2B_OPAY_COUNTRY || 'NG') !== 'NG') throw new Error('ShopMore B2B OPay currently supports Nigeria only');
    const origin = siteOrigin();
    const body = parseBody(req);
    const type = String(body.type || '');
    if (!['order','subscription'].includes(type)) return json(res, 400, { error: 'Choose an order or subscription payment' });
    const details = type === 'order'
      ? await startOrderPayment(session, String(body.orderId || '').trim())
      : await startSubscriptionPayment(session);
    if (details.existingAction) {
      return json(res, 200, {
        type, orderId: details.orderId || null, invoiceId: details.invoiceId || null,
        reference: details.reference, amount: details.amount, currency: 'NGN',
        status: 'PENDING', action: details.existingAction, paymentUrl: null,
        message: 'Resuming the existing OPay QR session. Do not create another payment.'
      });
    }
    if (!Number.isFinite(details.amount) || details.amount <= 0) throw new Error('The payable amount is invalid');
    const unit = minorUnit();
    if (unit !== 100) throw new Error('ShopMore B2B OPay requires the NGN minor-unit setting to be 100');
    const amountTotal = Math.round(details.amount * unit);
    if (!Number.isSafeInteger(amountTotal) || amountTotal <= 0) throw new Error('The payable amount is outside OPay limits');
    const payMethod = String(process.env.B2B_OPAY_PAY_METHOD || 'OpayWalletNgQR');
    if (payMethod !== 'OpayWalletNgQR') throw new Error('This ShopMore B2B checkout currently supports OPay Wallet QR only');
    const payload = {
      amount: { currency: 'NGN', total: amountTotal },
      callbackUrl: origin + '/api/b2b/opay/callback',
      country: process.env.B2B_OPAY_COUNTRY || 'NG',
      payMethod,
      product: { name: details.productName },
      reference: details.reference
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
    if (String(data.reference || '') !== details.reference) throw new Error('OPay returned a different payment reference');
    const orderNo = String(data.orderNo || '').trim();
    if (!orderNo) throw new Error('OPay did not return a payment order number');
    const action = data.nextAction || {};
    const qrCode = opayQrCode(action.qrCode);
    const saved = type === 'order'
      ? await supa('/rest/v1/supplier_b2b_orders?payment_reference=eq.' + encodeURIComponent(details.reference), {
          method: 'PATCH', headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({ opay_order_no: orderNo, opay_qr_code: qrCode })
        }, true)
      : await supa('/rest/v1/supplier_subscription_invoices?provider_reference=eq.' + encodeURIComponent(details.reference), {
          method: 'PATCH', headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({ opay_order_no: orderNo, opay_qr_code: qrCode })
        }, true);
    if (!saved.ok) throw new Error('OPay created a payment session, but ShopMore could not safely save it. Do not retry the payment; contact ShopMore support with reference ' + details.reference + '.');
    return json(res, 200, {
      type,
      orderId: details.orderId || null,
      invoiceId: details.invoiceId || null,
      reference: details.reference,
      amount: details.amount,
      currency: 'NGN',
      status: data.status || 'PENDING',
      action: { actionType: String(action.actionType || 'SCAN_QR_CODE'), qrCode },
      paymentUrl: null,
      message: 'Payment session created. ShopMore will only confirm payment after OPay server verification.'
    });
  } catch (error) {
    return json(res, 400, { error: error.message || 'Could not start the B2B OPay payment' });
  }
};
