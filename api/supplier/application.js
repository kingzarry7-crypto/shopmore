const { json, requireUser, supa } = require('../_supabase');

function parseBody(req) {
  if (typeof req.body === 'string') return JSON.parse(req.body);
  return req.body || {};
}

module.exports = async function(req, res) {
  const session = await requireUser(req, res);
  if (!session) return;

  if (req.method === 'GET') {
    try {
      const response = await supa(
        '/rest/v1/seller_accounts?user_id=eq.' + encodeURIComponent(session.user.id) +
        '&select=user_id,business_name,contact_phone,business_registration_type,cac_registration_number,business_address,business_category,business_description,application_terms_accepted_at,selected_plan_id,plan_selected_at,seller_status,subscription_status,current_period_start,current_period_end,verification_status,verification_submitted_at,verification_reviewed_at,verification_rejection_reason,created_at&limit=1',
        {},
        true
      );
      if (!response.ok) throw new Error('Could not load your supplier application');
      const account = (await response.json())[0] || null;
      let plan = null;
      if (account && account.selected_plan_id) {
        const planResponse = await supa(
          '/rest/v1/supplier_subscription_plans?id=eq.' + encodeURIComponent(account.selected_plan_id) +
          '&select=id,name,description,monthly_fee,commission_rate,billing_interval,requires_sales_contact,features&limit=1',
          {},
          true
        );
        if (planResponse.ok) plan = (await planResponse.json())[0] || null;
      }
      return json(res, 200, { application: account, selected_plan: plan, payment_enabled: false });
    } catch (error) {
      return json(res, 503, { error: error.message || 'Could not load supplier application' });
    }
  }

  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });

  try {
    const body = parseBody(req);
    const businessName = String(body.businessName || '').trim();
    const contactPhone = String(body.contactPhone || '').trim();
    const registrationType = String(body.registrationType || '').trim();
    const cacNumber = String(body.cacNumber || '').trim();
    const businessAddress = String(body.businessAddress || '').trim();
    const businessCategory = String(body.businessCategory || '').trim();
    const businessDescription = String(body.businessDescription || '').trim();
    const planId = String(body.planId || '').trim();
    const termsAccepted = body.termsAccepted === true;

    if (businessName.length < 2 || businessName.length > 160) return json(res, 400, { error: 'Business name must be 2 to 160 characters' });
    if (contactPhone.length < 7 || contactPhone.length > 40) return json(res, 400, { error: 'Enter a valid business phone number' });
    if (!['registered', 'individual', 'cooperative'].includes(registrationType)) return json(res, 400, { error: 'Choose a valid business registration type' });
    if (registrationType === 'registered' && (cacNumber.length < 3 || cacNumber.length > 80)) return json(res, 400, { error: 'Enter your CAC registration number' });
    if (businessAddress.length < 8 || businessAddress.length > 500) return json(res, 400, { error: 'Business address must be 8 to 500 characters' });
    if (businessCategory.length < 2 || businessCategory.length > 80) return json(res, 400, { error: 'Choose your business category' });
    if (businessDescription.length > 1000) return json(res, 400, { error: 'Business description must be 1,000 characters or fewer' });
    if (!/^[a-z0-9_-]{3,40}$/i.test(planId)) return json(res, 400, { error: 'Choose an available supplier plan' });
    if (!termsAccepted) return json(res, 400, { error: 'Please accept the supplier application terms' });

    const response = await supa('/rest/v1/rpc/submit_supplier_application', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        p_user_id: session.user.id,
        p_business_name: businessName,
        p_contact_phone: contactPhone,
        p_business_registration_type: registrationType,
        p_cac_registration_number: cacNumber,
        p_business_address: businessAddress,
        p_business_category: businessCategory,
        p_business_description: businessDescription,
        p_plan_id: planId,
        p_terms_accepted: true
      })
    }, true);
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 350);
      const status = /already|current state|awaiting review|cannot be/i.test(detail) ? 409 : 400;
      return json(res, status, { error: detail || 'Supplier application could not be submitted' });
    }
    const result = await response.json();
    return json(res, result.already_submitted ? 409 : 201, {
      ...result,
      message: result.already_submitted
        ? 'Your application is already in the verification process.'
        : 'Your supplier application has been submitted for manual review.',
      payment_enabled: false
    });
  } catch (error) {
    return json(res, 400, { error: error.message || 'Supplier application could not be submitted' });
  }
};
