const { json, requireUser, supa } = require('../_supabase');
const { b2bPaymentsConfigured, closeUnpaidPayment, applyVerifiedPayment } = require('../_b2b-opay');

module.exports = async function(req, res) {
  const session = await requireUser(req, res);
  if (!session) return;
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const planId = String(body.planId || '').trim();
    if (!/^[a-z0-9_-]{3,40}$/i.test(planId)) return json(res, 400, { error: 'Choose an available supplier plan' });
    const accountResponse = await supa('/rest/v1/seller_accounts?user_id=eq.' + encodeURIComponent(session.user.id) +
      '&select=selected_plan_id&limit=1', {}, true);
    if (!accountResponse.ok) throw new Error('Could not load your current supplier plan');
    const account = (await accountResponse.json())[0];
    if (!account) return json(res, 404, { error: 'Supplier account not found' });
    const currentPlanId = String(account.selected_plan_id || '');
    if (planId !== currentPlanId) {
      const pendingResponse = await supa('/rest/v1/supplier_subscription_invoices?supplier_id=eq.' +
        encodeURIComponent(session.user.id) + '&status=eq.pending' +
        '&select=id,plan_id,provider_reference,opay_order_no,opay_qr_code,amount,status,expires_at&order=created_at.asc&limit=100', {}, true);
      if (!pendingResponse.ok) throw new Error('Could not check outstanding supplier payment sessions');
      const pendingInvoices = await pendingResponse.json();
      if (pendingInvoices.length && !b2bPaymentsConfigured()) {
        return json(res, 409, { error: 'A supplier OPay payment session is still pending. The payment gateway is currently disabled, so ShopMore cannot safely close that session or change your plan yet.' });
      }
      for (const invoice of pendingInvoices) {
        if (!invoice.provider_reference || !invoice.opay_order_no || !invoice.opay_qr_code) {
          return json(res, 409, { error: 'An existing supplier payment session is not fully recorded. Contact ShopMore support before changing plans; do not pay again.' });
        }
        const closed = await closeUnpaidPayment(invoice.provider_reference, invoice.opay_order_no);
        if (closed.status === 'SUCCESS') {
          if (String(invoice.plan_id) === currentPlanId) {
            await applyVerifiedPayment(invoice.provider_reference, closed.data);
            return json(res, 409, { error: 'Your existing supplier subscription payment was completed and verified. Refresh your supplier workspace; your plan has not been changed.' });
          }
          return json(res, 409, { error: 'A payment for a previous supplier plan has completed. Contact ShopMore support to reconcile it before changing plans.' });
        }
        if (!['CLOSE','FAIL','NOT_FOUND'].includes(closed.status)) {
          return json(res, 409, { error: 'OPay has not confirmed that the existing payment session is closed. Your plan was not changed.' });
        }
        const nextStatus = closed.status === 'FAIL' ? 'failed' : 'expired';
        const update = await supa('/rest/v1/supplier_subscription_invoices?id=eq.' + encodeURIComponent(invoice.id) +
          '&status=eq.pending', {
            method: 'PATCH', headers: { Prefer: 'return=representation' },
            body: JSON.stringify({ status: nextStatus })
          }, true);
        if (!update.ok) throw new Error('OPay closed the session but ShopMore could not update its invoice record');
        const updatedRows = await update.json().catch(() => []);
        if (!updatedRows.length) {
          const verify = await supa('/rest/v1/supplier_subscription_invoices?id=eq.' + encodeURIComponent(invoice.id) +
            '&select=status&limit=1', {}, true);
          if (!verify.ok) throw new Error('Could not verify the previous supplier invoice state');
          const state = (await verify.json())[0];
          if (!state || state.status === 'pending') {
            return json(res, 409, { error: 'ShopMore could not safely close the previous invoice. Your plan was not changed.' });
          }
          if (state.status === 'successful') {
            return json(res, 409, { error: 'Your previous subscription payment has been verified. Refresh your supplier workspace before changing plans.' });
          }
        }
      }
    }
    const response = await supa('/rest/v1/rpc/select_supplier_subscription_plan', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ p_user_id: session.user.id, p_plan_id: planId })
    }, true);
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 300);
      const status = /contact ShopMore support|submit a supplier application/i.test(detail) ? 409 : 400;
      return json(res, status, { error: detail || 'Could not select supplier plan' });
    }
    return json(res, 200, {
      result: await response.json(),
      payment_enabled: false,
      message: 'Plan selection saved. No payment has been taken.'
    });
  } catch (error) {
    return json(res, 400, { error: error.message || 'Could not select supplier plan' });
  }
};
