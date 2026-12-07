'use strict';

const crypto = require('crypto');
const { json, supa } = require('../_supabase');
const { applySupplierSubscriptionPayment } = require('../_supplier-subscription-payments');
const { notifyUsers } = require('../_push');
const { notifyOrderPayment } = require('../_order-notifications');

function timingSafeStringEqual(a, b) {
  const left = Buffer.from(String(a || ''), 'utf8');
  const right = Buffer.from(String(b || ''), 'utf8');
  return left.length > 0 && left.length === right.length && crypto.timingSafeEqual(left, right);
}

function validWebhookSignature(req, secretHash) {
  const legacy = req.headers['verif-hash'] || '';
  if (timingSafeStringEqual(legacy, secretHash)) return true;
  const signature = req.headers['flutterwave-signature'] || '';
  if (!signature || typeof req.rawBody !== 'string') return false;
  const expected = crypto.createHmac('sha256', secretHash).update(req.rawBody, 'utf8').digest('base64');
  return timingSafeStringEqual(signature, expected);
}

async function verifyTransaction(secret, id) {
  const response = await fetch(
    'https://api.flutterwave.com/v3/transactions/' + encodeURIComponent(String(id)) + '/verify',
    { headers: { Authorization: 'Bearer ' + secret, Accept: 'application/json' } }
  );
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.status !== 'success' || !payload.data) {
    throw new Error('Flutterwave transaction verification failed');
  }
  return payload.data;
}

async function notifySupplierPaid(userId) {
  try {
    await notifyUsers([userId], {
      title: 'ShopMore supplier subscription active',
      body: 'Your supplier subscription payment was confirmed. Open your seller dashboard to continue.',
      tag: 'shopmore-supplier-subscription-' + userId,
      url: '/seller-dashboard.html'
    });
  } catch (error) {
    console.warn('ShopMore supplier subscription notification failed:', error.message);
  }
}

module.exports = async function(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
  const expected = String(process.env.FLW_WEBHOOK_SECRET_HASH || process.env.FLUTTERWAVE_WEBHOOK_SECRET_HASH || '');
  if (!expected) return json(res, 503, { error: 'Flutterwave webhook secret is not configured' });
  if (!validWebhookSignature(req, expected)) return json(res, 401, { error: 'Invalid Flutterwave webhook signature' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const event = String(body.event || body.type || '');
    const data = body.data || {};
    if (event !== 'charge.completed' || !data.id) return json(res, 200, { ok: true, ignored: true });

    const secret = process.env.FLW_SECRET_KEY || process.env.FLUTTERWAVE_SECRET_KEY;
    if (!secret) throw new Error('Flutterwave secret key is not configured');

    const ref = String(data.tx_ref || '');
    if (ref.startsWith('SMSUB_')) {
      const invoiceResponse = await supa(
        '/rest/v1/supplier_plan_invoices?tx_ref=eq.' + encodeURIComponent(ref) +
          '&select=seller_id,status&limit=1',
        {},
        true
      );
      if (!invoiceResponse.ok) throw new Error('Could not locate supplier subscription invoice');
      const invoice = (await invoiceResponse.json())[0];
      if (!invoice) return json(res, 200, { ok: true, ignored: true, reason: 'invoice_not_found' });
      if (invoice.status === 'successful') return json(res, 200, { ok: true, alreadyPaid: true, type: 'supplier_subscription' });

      const result = await applySupplierSubscriptionPayment(secret, data.id, ref, invoice.seller_id);
      if (result.applied === true) await notifySupplierPaid(invoice.seller_id);
      return json(res, 200, {
        ok: true,
        type: 'supplier_subscription',
        applied: result.applied === true,
        alreadyPaid: result.already_paid === true,
        reason: result.reason || null
      });
    }

    // Keep the retail order payment flow isolated from supplier subscriptions.
    const tx = await verifyTransaction(secret, data.id);
    const retailRef = String(tx.tx_ref || ref || '');
    if (!/^SMORD_/.test(retailRef)) return json(res, 200, { ok: true, ignored: true });
    if (String(tx.currency).toUpperCase() !== 'NGN') return json(res, 200, { ok: true, ignored: true, reason: 'currency_mismatch' });

    const orderResponse = await supa(
      '/rest/v1/orders?flutterwave_tx_ref=eq.' + encodeURIComponent(retailRef) +
        '&payment_provider=eq.flutterwave&select=id,total,payment_status,status,stock_reserved',
      {},
      true
    );
    if (!orderResponse.ok) throw new Error('Could not locate ShopMore order');
    const order = (await orderResponse.json())[0];
    if (!order) return json(res, 200, { ok: true, ignored: true });
    if (String(tx.tx_ref || '') !== retailRef || Number(tx.amount) !== Number(order.total)) {
      return json(res, 200, { ok: true, ignored: true, reason: 'payment_mismatch' });
    }

    const txStatus = String(tx.status || '').toLowerCase();
    if (txStatus === 'failed' || txStatus === 'cancelled') {
      if (order.payment_status === 'failed' || order.status === 'cancelled') {
        return json(res, 200, { ok: true, alreadyFailed: true });
      }
      if (order.payment_status !== 'pending' || order.status !== 'pending') {
        return json(res, 200, { ok: true, ignored: true, reason: 'order_not_pending' });
      }
      const failed = await supa(
        '/rest/v1/orders?id=eq.' + encodeURIComponent(order.id) + '&payment_status=eq.pending&status=eq.pending',
        { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ payment_status: 'failed', status: 'cancelled' }) },
        true
      );
      if (!failed.ok) throw new Error('Could not mark failed payment: ' + (await failed.text()).slice(0, 200));
      const failedRows = await failed.json();
      if (!failedRows.length) return json(res, 200, { ok: true, alreadyProcessed: true });
      // Mark the order failed first; release_order_stock refuses to release stock
      // after a concurrent successful payment has changed payment_status to paid.
      if (order.stock_reserved) {
        const released = await supa('/rest/v1/rpc/release_order_stock', {
          method: 'POST',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({ p_order_id: order.id })
        }, true);
        if (!released.ok) console.warn('ShopMore failed-payment stock release needs retry:', (await released.text()).slice(0, 180));
      }
      await notifyOrderPayment({ orderId: order.id, event: 'failed' });
      return json(res, 200, { ok: true, type: 'customer_order', orderId: order.id, failed: true });
    }

    if (txStatus !== 'successful') return json(res, 200, { ok: true, ignored: true, reason: 'payment_not_final' });
    if (order.payment_status === 'paid') return json(res, 200, { ok: true, alreadyPaid: true });
    if (order.payment_status !== 'pending' || order.status !== 'pending') {
      return json(res, 200, { ok: true, ignored: true, reason: 'order_not_pending' });
    }
    const paid = await supa(
      '/rest/v1/orders?id=eq.' + encodeURIComponent(order.id) + '&payment_status=eq.pending&status=eq.pending',
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ payment_status: 'paid', status: 'paid' })
      },
      true
    );
    if (!paid.ok) throw new Error('Could not mark verified order payment: ' + (await paid.text()).slice(0, 200));
    const paidRows = await paid.json();
    if (!paidRows.length) return json(res, 200, { ok: true, alreadyProcessed: true });
    await notifyOrderPayment({ orderId: order.id, event: 'success' });
    return json(res, 200, { ok: true, type: 'customer_order', orderId: order.id, paid: true });
  } catch (error) {
    return json(res, 500, { error: error.message || 'Webhook processing failed' });
  }
};
