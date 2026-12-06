'use strict';
const { json, requireUser, supa } = require('../../_supabase');
const { queryPaymentStatus, applyVerifiedPayment } = require('../../_b2b-opay');

module.exports = async function(req, res) {
  const session = await requireUser(req, res);
  if (!session) return;
  if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed' });
  if (String(process.env.B2B_OPAY_ENABLED || '').toLowerCase() !== 'true') return json(res, 503, { error: 'B2B OPay payments are not enabled yet' });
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
        '&payment_provider=eq.opay&select=payment_reference,opay_order_no,payment_status&limit=1', {}, true);
      if (!lookup.ok) throw new Error('Could not load the wholesale payment');
      const row = (await lookup.json())[0];
      if (!row) return json(res, 404, { error: 'Wholesale payment not found' });
      if (row.payment_status === 'paid') return json(res, 200, { paid: true, status: 'SUCCESS', type });
      reference = row.payment_reference;
      orderNo = row.opay_order_no;
    } else {
      const lookup = await supa('/rest/v1/supplier_subscription_invoices?id=eq.' + encodeURIComponent(id) +
        '&supplier_id=eq.' + encodeURIComponent(session.user.id) +
        '&select=provider_reference,opay_order_no,status&limit=1', {}, true);
      if (!lookup.ok) throw new Error('Could not load the supplier subscription invoice');
      const row = (await lookup.json())[0];
      if (!row) return json(res, 404, { error: 'Supplier subscription invoice not found' });
      if (row.status === 'successful') return json(res, 200, { paid: true, status: 'SUCCESS', type });
      reference = row.provider_reference;
      orderNo = row.opay_order_no;
    }
    if (!reference) throw new Error('No OPay reference is recorded for this payment');
    const verified = await queryPaymentStatus(reference, orderNo);
    const applied = await applyVerifiedPayment(reference, verified);
    return json(res, 200, { paid: applied.paid === true, status: String(verified.status || 'PENDING').toUpperCase(), type, reference });
  } catch (error) {
    return json(res, 400, { error: error.message || 'Could not verify B2B OPay payment' });
  }
};
