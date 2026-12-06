'use strict';
const { json, requireUser, supa } = require('../_supabase');
const { b2bPaymentsEnabled } = require('../_b2b-opay');

module.exports = async function(req, res) {
  const session = await requireUser(req, res);
  if (!session) return;
  if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed' });
  try {
    const accountResponse = await supa('/rest/v1/seller_accounts?user_id=eq.' + encodeURIComponent(session.user.id) +
      '&select=business_name,selected_plan_id,seller_status,subscription_status,verification_status,current_period_end&limit=1', {}, true);
    if (!accountResponse.ok) throw new Error('Could not load supplier billing details');
    const account = (await accountResponse.json())[0];
    if (!account) return json(res, 404, { error: 'Supplier account not found' });
    let plan = null;
    if (account.selected_plan_id) {
      const planResponse = await supa('/rest/v1/supplier_subscription_plans?id=eq.' + encodeURIComponent(account.selected_plan_id) +
        '&select=id,name,monthly_fee,billing_interval,requires_sales_contact,active&limit=1', {}, true);
      if (!planResponse.ok) throw new Error('Could not load your selected supplier plan');
      plan = (await planResponse.json())[0] || null;
    }
    const invoiceResponse = await supa('/rest/v1/supplier_subscription_invoices?supplier_id=eq.' +
      encodeURIComponent(session.user.id) + '&select=id,provider_reference,amount,currency,status,expires_at,paid_at,created_at&order=created_at.desc&limit=1', {}, true);
    if (!invoiceResponse.ok) throw new Error('Could not load supplier invoices');
    const invoice = (await invoiceResponse.json())[0] || null;
    return json(res, 200, {
      supplier: {
        business_name: account.business_name,
        seller_status: account.seller_status,
        verification_status: account.verification_status,
        subscription_status: account.subscription_status,
        current_period_end: account.current_period_end
      },
      plan,
      latest_invoice: invoice,
      payment_enabled: Boolean(b2bPaymentsEnabled() && plan && plan.active && !plan.requires_sales_contact && Number(plan.monthly_fee) > 0)
    });
  } catch (error) {
    return json(res, 503, { error: error.message || 'Could not load supplier billing details' });
  }
};
