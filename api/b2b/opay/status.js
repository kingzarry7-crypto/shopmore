'use strict';
const { json, requireUser, supa } = require('../../_supabase');
const { queryPaymentStatus, closeUnpaidPayment, applyVerifiedPayment, b2bPaymentsConfigured } = require('../../_b2b-opay');

module.exports = async function(req, res) {
  const session = await requireUser(req, res);
  if (!session) return;
  if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed' });
  if (!b2bPaymentsConfigured()) return json(res, 503, { error: 'B2B OPay reconciliation is not configured' });
  try {
    const type = String(req.query.type || '');
    const id = String(req.query.id || '').trim();
    if (!['order','subscription'].includes(type) || !/^[0-9a-f-]{36}$/i.test(id)) {
      return json(res, 400, { error: 'A valid B2B payment reference is required' });
    }
    let reference = '', orderNo = '';
    if (type === 'order') {
      const lookup = await supa('/rest/v1/supplier_b2b_orders?id=eq.' + encodeURIComponent(id) +
        '&buyer_user_id=eq.' + encodeURIComponent(session.user.id) +
        '&select=payment_reference,payment_provider,opay_order_no,opay_qr_code,opay_expires_at,payment_status,status&limit=1', {}, true);
      if (!lookup.ok) throw new Error('Could not load the wholesale payment');
      const row = (await lookup.json())[0];
      if (!row) return json(res, 404, { error: 'Wholesale payment not found' });
      if (row.payment_status === 'paid') return json(res, 200, { paid: true, status: 'SUCCESS', type });
      if (row.payment_status === 'not_started' && row.status === 'accepted' && !row.payment_reference) {
        return json(res, 200, { paid: false, status: 'EXPIRED', retry: true, type });
      }
      if (row.payment_provider !== 'opay') return json(res, 409, { error: 'This order does not have an active OPay payment session' });
      reference = row.payment_reference;
      orderNo = row.opay_order_no;
      const expiryMs = Date.parse(row.opay_expires_at || '');
      if (reference && (!Number.isFinite(expiryMs) || expiryMs <= Date.now())) {
        const closed = await closeUnpaidPayment(reference, orderNo || null);
        if (closed.status === 'SUCCESS') {
          const applied = await applyVerifiedPayment(reference, closed.data);
          return json(res, 200, { paid: applied.paid === true, status: 'SUCCESS', type, reference });
        }
        if (!['CLOSE','FAIL','NOT_FOUND'].includes(closed.status)) {
          return json(res, 409, { error: 'OPay has not confirmed that this expired order payment is closed. Do not pay again.' });
        }
        const reset = await supa('/rest/v1/supplier_b2b_orders?id=eq.' + encodeURIComponent(id) +
          '&buyer_user_id=eq.' + encodeURIComponent(session.user.id) +
          '&status=eq.accepted&payment_status=eq.pending&payment_reference=eq.' + encodeURIComponent(reference), {
            method: 'PATCH', headers: { Prefer: 'return=representation' },
            body: JSON.stringify({
              payment_provider: null, payment_status: 'not_started', payment_reference: null,
              opay_order_no: null, opay_qr_code: null, opay_expires_at: null
            })
          }, true);
        if (!reset.ok) throw new Error('OPay closed the order payment but ShopMore could not reset the payment record');
        const resetRows = await reset.json().catch(() => []);
        if (!resetRows.length) {
          const verify = await supa('/rest/v1/supplier_b2b_orders?id=eq.' + encodeURIComponent(id) +
            '&buyer_user_id=eq.' + encodeURIComponent(session.user.id) + '&select=payment_status&limit=1', {}, true);
          if (!verify.ok) throw new Error('Could not verify the order after closing its OPay session');
          const state = (await verify.json())[0];
          if (state && state.payment_status === 'paid') return json(res, 200, { paid: true, status: 'SUCCESS', type, reference });
          throw new Error('The order payment changed while the previous OPay session was closing. Refresh the order.');
        }
        return json(res, 200, { paid: false, status: 'EXPIRED', retry: true, type, reference });
      }
    } else {
      const lookup = await supa('/rest/v1/supplier_subscription_invoices?id=eq.' + encodeURIComponent(id) +
        '&supplier_id=eq.' + encodeURIComponent(session.user.id) +
        '&select=provider_reference,opay_order_no,opay_qr_code,status,expires_at&limit=1', {}, true);
      if (!lookup.ok) throw new Error('Could not load the supplier subscription invoice');
      const row = (await lookup.json())[0];
      if (!row) return json(res, 404, { error: 'Supplier subscription invoice not found' });
      if (row.status === 'successful') return json(res, 200, { paid: true, status: 'SUCCESS', type });
      if (row.status !== 'pending') return json(res, 200, { paid: false, status: String(row.status || 'expired').toUpperCase(), retry: true, type, reference: row.provider_reference });
      reference = row.provider_reference;
      orderNo = row.opay_order_no;
      const expiryMs = Date.parse(row.expires_at || '');
      if (!Number.isFinite(expiryMs) || expiryMs <= Date.now()) {
        if (!row.opay_order_no || !row.opay_qr_code) {
          return json(res, 409, { error: 'The subscription invoice has expired but its OPay session is not fully recorded. Contact ShopMore support; do not pay again.' });
        }
        const closed = await closeUnpaidPayment(reference, orderNo);
        if (closed.status === 'SUCCESS') {
          const applied = await applyVerifiedPayment(reference, closed.data);
          return json(res, 200, { paid: applied.paid === true, status: 'SUCCESS', type, reference });
        }
        if (!['CLOSE','FAIL','NOT_FOUND'].includes(closed.status)) {
          return json(res, 409, { error: 'OPay has not confirmed that this expired payment session is closed. Do not pay again.' });
        }
        const nextStatus = closed.status === 'FAIL' ? 'failed' : 'expired';
        const update = await supa('/rest/v1/supplier_subscription_invoices?id=eq.' + encodeURIComponent(id) +
          '&supplier_id=eq.' + encodeURIComponent(session.user.id) + '&status=eq.pending', {
            method: 'PATCH', headers: { Prefer: 'return=representation' },
            body: JSON.stringify({ status: nextStatus })
          }, true);
        if (!update.ok) throw new Error('OPay closed the payment but ShopMore could not update the invoice');
        const rows = await update.json().catch(() => []);
        if (!rows.length) {
          const check = await supa('/rest/v1/supplier_subscription_invoices?id=eq.' + encodeURIComponent(id) +
            '&supplier_id=eq.' + encodeURIComponent(session.user.id) + '&select=status&limit=1', {}, true);
          if (!check.ok) throw new Error('Could not verify the expired supplier invoice');
          const state = (await check.json())[0];
          if (state && state.status === 'successful') return json(res, 200, { paid: true, status: 'SUCCESS', type, reference });
          if (!state || state.status === 'pending') throw new Error('ShopMore could not safely mark the closed invoice as expired');
        }
        return json(res, 200, { paid: false, status: nextStatus.toUpperCase(), type, reference });
      }
    }
    if (!reference) throw new Error('No OPay reference is recorded for this payment');
    const verified = await queryPaymentStatus(reference, orderNo);
    const applied = await applyVerifiedPayment(reference, verified);
    return json(res, 200, { paid: applied.paid === true, status: String(verified.status || 'PENDING').toUpperCase(), type, reference });
  } catch (error) {
    return json(res, 400, { error: error.message || 'Could not verify B2B OPay payment' });
  }
};
