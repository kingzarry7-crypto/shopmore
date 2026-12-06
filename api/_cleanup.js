const { supa } = require('./_supabase');
const { b2bPaymentsConfigured, closeUnpaidPayment, applyVerifiedPayment } = require('./_b2b-opay');

async function cleanupExpiredOrders() {
  const legacyMinutes = Math.max(1, Number(process.env.PAYMENT_EXPIRE_MINUTES || process.env.OPAY_EXPIRE_MINUTES || 30));
  const legacyCutoff = new Date(Date.now() - legacyMinutes * 60 * 1000).toISOString();
  const now = new Date().toISOString();
  const filters = '(or(payment_provider.in.(opay,palmpay,flutterwave),and(payment_provider.is.null,payment_method.eq.opay)),or(payment_expires_at.lt.' + now + ',and(payment_expires_at.is.null,created_at.lt.' + legacyCutoff + ')))';

  const response = await supa(
    '/rest/v1/orders?status=eq.pending&payment_status=eq.pending&stock_reserved=eq.true&and=' + encodeURIComponent(filters) + '&select=id&limit=50',
    {},
    true
  );
  if (!response.ok) throw new Error('Could not load expired orders');

  const orders = await response.json();
  let released = 0;
  let failed = 0;

  for (const order of orders) {
    // This database function locks the order row, rechecks its expiry/payment
    // state, releases inventory, and marks it failed/cancelled atomically.
    const result = await supa('/rest/v1/rpc/expire_pending_order_stock', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        p_order_id: order.id,
        p_legacy_cutoff: legacyCutoff
      })
    }, true);

    if (!result.ok) {
      failed++;
      continue;
    }

    const didExpire = await result.json().catch(() => false);
    if (didExpire === true) released++;
  }

  return { released, scanned: orders.length, failed };
}

async function cleanupExpiredSupplierSubscriptionInvoices() {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY || !b2bPaymentsConfigured()) {
    return { scanned: 0, closed: 0, applied: 0, failed: 0, skipped: true };
  }
  const now = new Date().toISOString();
  const response = await supa('/rest/v1/supplier_subscription_invoices?status=eq.pending&expires_at=lte.' +
    encodeURIComponent(now) + '&select=id,provider_reference,opay_order_no&order=expires_at.asc&limit=50', {}, true);
  if (!response.ok) throw new Error('Could not load expired B2B supplier subscription invoices');
  const invoices = await response.json();
  let closedCount = 0, appliedCount = 0, failedCount = 0;
  for (const invoice of invoices) {
    try {
      if (!invoice.provider_reference) throw new Error('Expired supplier invoice has no OPay reference');
      const result = await closeUnpaidPayment(invoice.provider_reference, invoice.opay_order_no || null);
      if (result.status === 'SUCCESS') {
        await applyVerifiedPayment(invoice.provider_reference, result.data);
        appliedCount++;
        continue;
      }
      if (!['CLOSE','FAIL','NOT_FOUND'].includes(result.status)) {
        throw new Error('OPay did not confirm a terminal state for the expired invoice');
      }
      const nextStatus = result.status === 'FAIL' ? 'failed' : 'expired';
      const update = await supa('/rest/v1/supplier_subscription_invoices?id=eq.' + encodeURIComponent(invoice.id) +
        '&status=eq.pending', {
          method: 'PATCH', headers: { Prefer: 'return=representation' },
          body: JSON.stringify({ status: nextStatus })
        }, true);
      if (!update.ok) throw new Error('Could not update the expired supplier invoice after OPay closure');
      const rows = await update.json().catch(() => []);
      if (rows.length) {
        closedCount++;
      } else {
        const verify = await supa('/rest/v1/supplier_subscription_invoices?id=eq.' + encodeURIComponent(invoice.id) +
          '&select=status&limit=1', {}, true);
        if (!verify.ok) throw new Error('Could not verify supplier invoice status after closure');
        const state = (await verify.json())[0];
        if (!state || state.status === 'pending') throw new Error('Expired supplier invoice remains pending after OPay closure');
        if (state.status === 'successful') appliedCount++;
      }
    } catch (error) {
      failedCount++;
      // Do not mark the invoice expired when the provider result is uncertain.
      console.error('B2B supplier invoice cleanup failed:', invoice.id, error.message);
    }
  }
  return { scanned: invoices.length, closed: closedCount, applied: appliedCount, failed: failedCount };
}

async function cleanupExpiredSupplierB2BOrderPayments() {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY || !b2bPaymentsConfigured()) {
    return { scanned: 0, closed: 0, applied: 0, failed: 0, skipped: true };
  }
  const now = new Date().toISOString();
  const response = await supa('/rest/v1/supplier_b2b_orders?status=eq.accepted&payment_provider=eq.opay&payment_status=eq.pending' +
    '&opay_expires_at=lte.' + encodeURIComponent(now) +
    '&select=id,payment_reference,opay_order_no&order=opay_expires_at.asc&limit=50', {}, true);
  if (!response.ok) throw new Error('Could not load expired B2B wholesale payment sessions');
  const orders = await response.json();
  let closedCount = 0, appliedCount = 0, failedCount = 0;
  for (const order of orders) {
    try {
      if (!order.payment_reference) throw new Error('Expired wholesale order has no OPay reference');
      const result = await closeUnpaidPayment(order.payment_reference, order.opay_order_no || null);
      if (result.status === 'SUCCESS') {
        await applyVerifiedPayment(order.payment_reference, result.data);
        appliedCount++;
        continue;
      }
      if (!['CLOSE','FAIL','NOT_FOUND'].includes(result.status)) {
        throw new Error('OPay did not confirm a terminal state for the expired wholesale payment');
      }
      const reset = await supa('/rest/v1/supplier_b2b_orders?id=eq.' + encodeURIComponent(order.id) +
        '&status=eq.accepted&payment_status=eq.pending&payment_reference=eq.' + encodeURIComponent(order.payment_reference), {
          method: 'PATCH', headers: { Prefer: 'return=representation' },
          body: JSON.stringify({
            payment_provider: null, payment_status: 'not_started', payment_reference: null,
            opay_order_no: null, opay_qr_code: null, opay_expires_at: null
          })
        }, true);
      if (!reset.ok) throw new Error('Could not reset the wholesale order after OPay closed its session');
      const rows = await reset.json().catch(() => []);
      if (rows.length) {
        closedCount++;
      } else {
        const verify = await supa('/rest/v1/supplier_b2b_orders?id=eq.' + encodeURIComponent(order.id) +
          '&select=payment_status&limit=1', {}, true);
        if (!verify.ok) throw new Error('Could not verify wholesale order state after OPay closure');
        const state = (await verify.json())[0];
        if (!state || !['not_started','paid'].includes(state.payment_status)) {
          throw new Error('Wholesale order payment remains pending after OPay closure');
        }
        if (state.payment_status === 'paid') appliedCount++;
      }
    } catch (error) {
      failedCount++;
      // An uncertain provider response must never make another QR payable.
      console.error('B2B wholesale OPay cleanup failed:', order.id, error.message);
    }
  }
  return { scanned: orders.length, closed: closedCount, applied: appliedCount, failed: failedCount };
}

module.exports = { cleanupExpiredOrders, cleanupExpiredSupplierSubscriptionInvoices, cleanupExpiredSupplierB2BOrderPayments };
