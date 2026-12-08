const { json, requireAdmin, supa } = require('../_supabase');
const { notifyUsers } = require('../_push');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const REVIEW_STATUSES = new Set(['pending', 'under_review', 'needs_information', 'rejected', 'verified']);

function queryValue(req, key) {
  if (req.query && req.query[key] !== undefined) return String(req.query[key]);
  try { return new URL(req.url, 'https://shopmore.invalid').searchParams.get(key) || ''; }
  catch { return ''; }
}

module.exports = async function (req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  if (req.method === 'GET') {
    const requestedStatus = queryValue(req, 'status') || 'pending,under_review,needs_information';
    const statuses = requestedStatus.split(',').map(value => value.trim()).filter(Boolean);
    if (!statuses.length || statuses.length > 5 || statuses.some(value => !REVIEW_STATUSES.has(value))) {
      return json(res, 400, { error: 'Choose valid supplier verification statuses' });
    }

    try {
      const filter = statuses.map(value => '"' + value + '"').join(',');
      const response = await supa(
        '/rest/v1/seller_accounts?select=user_id,business_name,contact_phone,seller_status,subscription_status,current_period_end,verification_status,cac_registration_number,business_address,identity_verification_ref,bank_verification_ref,bank_account_last4,verification_submitted_at,verification_reviewed_at,verification_rejection_reason,created_at&verification_status=in.(' +
          encodeURIComponent(filter) + ')&order=verification_submitted_at.asc.nullsfirst,created_at.asc&limit=100',
        {},
        true
      );
      if (!response.ok) throw new Error('Could not load supplier verification queue');
      const suppliers = await response.json();
      if (!suppliers.length) return json(res, 200, { suppliers: [] });

      const ids = suppliers.map(row => '"' + String(row.user_id).replace(/"/g, '') + '"').join(',');
      const profilesResponse = await supa(
        '/rest/v1/profiles?select=id,email,full_name,phone&id=in.(' + encodeURIComponent(ids) + ')',
        {},
        true
      );
      if (!profilesResponse.ok) throw new Error('Could not load supplier contact profiles');
      const profiles = new Map((await profilesResponse.json()).map(profile => [String(profile.id), profile]));
      return json(res, 200, {
        suppliers: suppliers.map(supplier => {
          const profile = profiles.get(String(supplier.user_id)) || {};
          return {
            ...supplier,
            email: String(profile.email || '').slice(0, 200),
            contact_name: String(profile.full_name || '').slice(0, 120),
            profile_phone: String(profile.phone || '').slice(0, 40)
          };
        })
      });
    } catch (error) {
      console.error('ShopMore supplier verification queue failed:', error.message);
      return json(res, 503, { error: error.message || 'Could not load supplier applications' });
    }
  }

  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const sellerId = String(body.sellerId || '').trim();
    const decision = String(body.decision || '').trim();
    const reason = String(body.reason || '').trim();

    if (!UUID_RE.test(sellerId)) return json(res, 400, { error: 'A valid supplier account is required' });
    if (!['start_review', 'approve', 'reject', 'needs_information', 'suspend'].includes(decision)) {
      return json(res, 400, { error: 'Choose a valid verification action' });
    }
    if (['reject', 'needs_information', 'suspend'].includes(decision) && (reason.length < 5 || reason.length > 500)) {
      return json(res, 400, { error: 'Enter a reason between 5 and 500 characters' });
    }
    if (reason.length > 500) return json(res, 400, { error: 'Reason must be 500 characters or fewer' });

    const response = await supa('/rest/v1/rpc/admin_review_supplier_verification', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        p_seller_id: sellerId,
        p_admin_id: admin.user.id,
        p_decision: decision,
        p_reason: reason
      })
    }, true);
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 400);
      const status = /not found/i.test(detail) ? 404 : /current state|awaiting review|cannot be approved|already verified/i.test(detail) ? 409 : 400;
      return json(res, status, { error: detail || 'Supplier verification action failed' });
    }
    const result = await response.json();
    if (decision === 'approve') {
      try {
        await notifyUsers([sellerId], {
          title: 'Your ShopMore supplier application is approved',
          body: 'Your business has been verified. Your 7-day free trial is now active. Open your seller dashboard to explore your supplier tools.',
          tag: 'shopmore-supplier-approved-' + sellerId,
          url: '/seller-dashboard.html'
        });
      } catch (notificationError) {
        console.warn('ShopMore supplier approval notification failed:', notificationError.message);
      }
    }
    return json(res, 200, { result });
  } catch (error) {
    console.error('ShopMore supplier verification action failed:', error.message);
    return json(res, 400, { error: error.message || 'Supplier verification action failed' });
  }
};
