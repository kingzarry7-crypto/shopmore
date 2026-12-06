'use strict';

const crypto = require('crypto');
const { json, requireUser, supa } = require('../_supabase');
const { applySupplierSubscriptionPayment } = require('../_supplier-subscription-payments');
const { notifyUsers } = require('../_push');

function query(req, key) {
  return req.query && req.query[key] !== undefined ? String(req.query[key]) : '';
}

async function notifyPaidSupplier(userId) {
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
  const session = await requireUser(req, res);
  if (!session) return;

  const secret = process.env.FLW_SECRET_KEY || process.env.FLUTTERWAVE_SECRET_KEY || '';

  if (req.method === 'GET') {
    try {
      const txRef = query(req, 'tx_ref').trim();
      const transactionId = query(req, 'transaction_id').trim();
      if (txRef || transactionId) {
        if (!txRef || !transactionId) return json(res, 400, { error: 'Payment reference and transaction ID are required' });
        if (!secret) return json(res, 503, { error: 'Flutterwave subscription payments are not configured yet' });
        const result = await applySupplierSubscriptionPayment(secret, transactionId, txRef, session.user.id);
        if (result.applied === true) await notifyPaidSupplier(session.user.id);
        return json(res, 200, {
          paid: result.paid === true || result.applied === true || result.already_paid === true,
          already_paid: result.already_paid === true,
          status: result.status || (result.applied || result.already_paid ? 'successful' : 'pending'),
          period_end: result.period_end || null
        });
      }

      const accountResponse = await supa(
        '/rest/v1/seller_accounts?user_id=eq.' + encodeURIComponent(session.user.id) +
          '&select=user_id,business_name,verification_status,seller_status,subscription_status,selected_plan_id,current_period_start,current_period_end,verification_submitted_at,verification_reviewed_at,verification_rejection_reason&limit=1',
        {},
        true
      );
      if (!accountResponse.ok) throw new Error('Could not load supplier account status');
      const application = (await accountResponse.json())[0] || null;
      let plan = null, invoice = null;
      if (application && application.selected_plan_id) {
        const planResponse = await supa(
          '/rest/v1/supplier_subscription_plans?id=eq.' + encodeURIComponent(application.selected_plan_id) +
            '&select=id,name,monthly_fee,billing_interval,requires_sales_contact&limit=1',
          {},
          true
        );
        if (planResponse.ok) plan = (await planResponse.json())[0] || null;
      }
      if (application) {
        const invoiceResponse = await supa(
          '/rest/v1/supplier_plan_invoices?seller_id=eq.' + encodeURIComponent(session.user.id) +
            '&select=id,plan_id,tx_ref,amount,currency,status,expires_at,paid_at,period_end&order=created_at.desc&limit=1',
          {},
          true
        );
        if (invoiceResponse.ok) invoice = (await invoiceResponse.json())[0] || null;
        if (invoice && invoice.status === 'pending' && Date.parse(invoice.expires_at || '') <= Date.now()) invoice.status = 'expired';
      }
      return json(res, 200, {
        application,
        selected_plan: plan,
        latest_invoice: invoice,
        payment_enabled: Boolean(secret),
        payment_provider: 'flutterwave',
        payment_methods: ['card', 'bank_transfer']
      });
    } catch (error) {
      return json(res, 503, { error: error.message || 'Could not load supplier subscription status' });
    }
  }

  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
  if (!secret) return json(res, 503, { error: 'Flutterwave is not configured on the payment server' });

  try {
    const accountResponse = await supa(
      '/rest/v1/seller_accounts?user_id=eq.' + encodeURIComponent(session.user.id) +
        '&select=user_id,verification_status,seller_status,selected_plan_id&limit=1',
      {},
      true
    );
    if (!accountResponse.ok) throw new Error('Could not verify your supplier account');
    const account = (await accountResponse.json())[0];
    if (!account) return json(res, 404, { error: 'Submit a supplier application first' });
    if (account.verification_status !== 'verified') {
      return json(res, 403, { error: 'Your ShopMore supplier application must be approved before you can pay for a subscription' });
    }
    if (account.seller_status === 'suspended') {
      return json(res, 403, { error: 'Your supplier account is suspended. Contact ShopMore support' });
    }
    if (!account.selected_plan_id) return json(res, 400, { error: 'Choose a supplier plan before starting payment' });
    if (!session.user.email) return json(res, 400, { error: 'Add an email address to your ShopMore account before starting supplier payment' });

    const txRef = 'SMSUB_' + String(session.user.id).replace(/-/g, '') + '_' + crypto.randomBytes(12).toString('hex');
    const invoiceResponse = await supa('/rest/v1/rpc/create_supplier_plan_invoice', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ p_user_id: session.user.id, p_tx_ref: txRef })
    }, true);
    if (!invoiceResponse.ok) {
      const detail = (await invoiceResponse.text()).slice(0, 350);
      const status = /must be approved|suspended|pending payment|already active|Enterprise|plan/i.test(detail) ? 409 : 400;
      return json(res, status, { error: detail || 'Could not prepare supplier subscription invoice' });
    }
    const invoice = await invoiceResponse.json();
    if (invoice.payment_link) {
      return json(res, 200, { paymentLink: invoice.payment_link, txRef: invoice.tx_ref, amount: invoice.amount, currency: invoice.currency });
    }

    const profileResponse = await supa(
      '/rest/v1/profiles?id=eq.' + encodeURIComponent(session.user.id) + '&select=full_name,phone&limit=1',
      {},
      true
    );
    const profile = profileResponse.ok ? (await profileResponse.json())[0] || {} : {};
    const origin = String(process.env.SITE_URL || 'https://shopmore.best').replace(/\/$/, '');
    const payload = {
      tx_ref: invoice.tx_ref,
      amount: Number(invoice.amount).toFixed(2),
      currency: 'NGN',
      payment_options: 'card, banktransfer',
      session_duration: 60,
      redirect_url: origin + '/seller-dashboard.html',
      customer: {
        email: String(session.user.email).trim().toLowerCase(),
        name: String(profile.full_name || session.user.user_metadata?.full_name || 'ShopMore Supplier').slice(0, 120),
        phonenumber: String(profile.phone || session.user.phone || '').slice(0, 40)
      },
      customizations: {
        title: 'ShopMore supplier subscription',
        description: 'Monthly ' + invoice.plan_id + ' supplier subscription'
      },
      meta: { purpose: 'supplier_subscription', supplier_id: session.user.id, plan_id: invoice.plan_id }
    };
    const checkoutResponse = await fetch('https://api.flutterwave.com/v3/payments', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + secret, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload)
    });
    const checkout = await checkoutResponse.json().catch(() => ({}));
    if (!checkoutResponse.ok || checkout.status !== 'success' || !checkout.data?.link) {
      throw new Error(checkout.message || 'Flutterwave could not start supplier checkout');
    }

    const saveLink = await supa(
      '/rest/v1/supplier_plan_invoices?tx_ref=eq.' + encodeURIComponent(invoice.tx_ref) +
        '&seller_id=eq.' + encodeURIComponent(session.user.id) + '&status=eq.pending',
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ payment_link: checkout.data.link })
      },
      true
    );
    if (!saveLink.ok) throw new Error('Checkout was created but ShopMore could not save the payment link. Contact support before retrying.');
    return json(res, 200, {
      paymentLink: checkout.data.link,
      txRef: invoice.tx_ref,
      amount: invoice.amount,
      currency: invoice.currency,
      paymentMethods: ['card', 'bank_transfer']
    });
  } catch (error) {
    return json(res, 400, { error: error.message || 'Could not start supplier subscription payment' });
  }
};
