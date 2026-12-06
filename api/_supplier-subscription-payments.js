'use strict';

const { supa } = require('./_supabase');

async function verifyFlutterwaveTransaction(secret, transactionId) {
  if (!/^\d{1,24}$/.test(String(transactionId || ''))) {
    throw new Error('A valid Flutterwave transaction ID is required');
  }
  const response = await fetch(
    'https://api.flutterwave.com/v3/transactions/' + encodeURIComponent(String(transactionId)) + '/verify',
    { headers: { Authorization: 'Bearer ' + secret, Accept: 'application/json' } }
  );
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.status !== 'success' || !payload.data) {
    throw new Error('Flutterwave could not verify this supplier subscription payment');
  }
  return payload.data;
}

async function applySupplierSubscriptionPayment(secret, transactionId, txRef, sellerId) {
  const ref = String(txRef || '').trim();
  if (!/^SMSUB_[A-Za-z0-9_-]{20,100}$/.test(ref)) {
    throw new Error('Invalid supplier subscription reference');
  }

  const invoiceResponse = await supa(
    '/rest/v1/supplier_plan_invoices?tx_ref=eq.' + encodeURIComponent(ref) +
      '&seller_id=eq.' + encodeURIComponent(sellerId) +
      '&select=id,seller_id,plan_id,tx_ref,amount,currency,status,flutterwave_transaction_id,expires_at,period_end&limit=1',
    {},
    true
  );
  if (!invoiceResponse.ok) throw new Error('Could not find the supplier subscription invoice');
  const invoice = (await invoiceResponse.json())[0];
  if (!invoice) return { applied: false, reason: 'invoice_not_found' };
  if (invoice.status === 'successful') {
    return { applied: false, already_paid: true, period_end: invoice.period_end };
  }
  if (invoice.status !== 'pending') {
    return { applied: false, reason: 'invoice_not_payable' };
  }

  const transaction = await verifyFlutterwaveTransaction(secret, transactionId);
  if (String(transaction.tx_ref || '') !== ref) {
    throw new Error('Flutterwave transaction reference does not match this invoice');
  }
  if (String(transaction.status || '').toLowerCase() !== 'successful') {
    return { applied: false, paid: false, status: String(transaction.status || 'pending') };
  }
  if (String(transaction.currency || '').toUpperCase() !== 'NGN') {
    throw new Error('Supplier subscriptions must be paid in NGN');
  }
  const amount = Number(transaction.amount);
  const expected = Number(invoice.amount);
  if (!Number.isFinite(amount) || !Number.isFinite(expected) || amount.toFixed(2) !== expected.toFixed(2)) {
    throw new Error('The verified payment amount does not match the supplier subscription invoice');
  }

  const appliedResponse = await supa('/rest/v1/rpc/apply_supplier_plan_invoice_payment', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      p_seller_id: sellerId,
      p_tx_ref: ref,
      p_transaction_id: Number(transaction.id || transactionId),
      p_amount: amount,
      p_currency: String(transaction.currency || 'NGN'),
      p_paid_at: transaction.created_at || new Date().toISOString()
    })
  }, true);
  if (!appliedResponse.ok) {
    const detail = (await appliedResponse.text()).slice(0, 300);
    throw new Error(detail || 'Verified payment could not activate the supplier subscription');
  }
  const result = await appliedResponse.json();
  return { ...result, paid: true, invoice, payment_type: transaction.payment_type || '' };
}

module.exports = { verifyFlutterwaveTransaction, applySupplierSubscriptionPayment };
