'use strict';

const { json, requireAdmin, supa } = require('../_supabase');
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ALLOWED_STATUSES = new Set(['pending','under_review','approved','rejected','needs_information','suspended']);

function queryValue(req, key) {
  if (req.query && req.query[key] !== undefined) return String(req.query[key]);
  try { return new URL(req.url, 'https://shopmore.invalid').searchParams.get(key) || ''; }
  catch { return ''; }
}

module.exports = async function(req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  if (req.method === 'GET') {
    const selected = (queryValue(req, 'status') || 'pending,under_review,needs_information')
      .split(',').map(value => value.trim()).filter(Boolean);
    if (!selected.length || selected.length > ALLOWED_STATUSES.size ||
        selected.some(status => !ALLOWED_STATUSES.has(status))) {
      return json(res, 400, { error: 'Choose valid supplier product listing statuses.' });
    }
    try {
      const filter = selected.map(value => '"' + value + '"').join(',');
      const response = await supa(
        '/rest/v1/supplier_product_listings?select=id,supplier_id,title,description,category,brand,sku,image_url,images,minimum_order_quantity,available_quantity,status,review_note,submitted_at,reviewed_at,created_at,updated_at&status=in.(' +
        encodeURIComponent(filter) + ')&order=submitted_at.asc.nullsfirst,created_at.asc&limit=100',
        {}, true
      );
      if (!response.ok) throw new Error('Could not load supplier product review queue.');
      const listings = await response.json();
      if (!listings.length) return json(res, 200, { listings: [] });

      const supplierIds = [...new Set(listings.map(row => String(row.supplier_id)))];
      const inFilter = supplierIds.map(id => '"' + id.replace(/"/g, '') + '"').join(',');
      const [accountsResponse, tiersResponse] = await Promise.all([
        supa('/rest/v1/seller_accounts?select=user_id,business_name,verification_status,seller_status,subscription_status,current_period_end,selected_plan_id&user_id=in.(' + encodeURIComponent(inFilter) + ')', {}, true),
        supa('/rest/v1/supplier_wholesale_price_tiers?select=id,listing_id,minimum_quantity,unit_price,sort_order&listing_id=in.(' +
          encodeURIComponent(listings.map(row => '"' + String(row.id) + '"').join(',')) + ')&order=sort_order.asc', {}, true)
      ]);
      if (!accountsResponse.ok || !tiersResponse.ok) throw new Error('Could not load supplier listing details.');
      const accounts = new Map((await accountsResponse.json()).map(row => [String(row.user_id), row]));
      const tiers = await tiersResponse.json();
      const tierMap = new Map();
      tiers.forEach(tier => {
        const rows = tierMap.get(tier.listing_id) || [];
        rows.push(tier);
        tierMap.set(tier.listing_id, rows);
      });
      return json(res, 200, {
        listings: listings.map(row => ({
          ...row,
          supplier: accounts.get(String(row.supplier_id)) || null,
          price_tiers: tierMap.get(row.id) || []
        }))
      });
    } catch (error) {
      console.error('ShopMore supplier product queue failed:', error.message);
      return json(res, 503, { error: error.message || 'Could not load supplier product listings.' });
    }
  }

  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const listingId = String(body.listingId || '').trim();
    const decision = String(body.decision || '').trim();
    const reason = String(body.reason || '').trim();
    if (!UUID_RE.test(listingId)) return json(res, 400, { error: 'A valid supplier product listing is required.' });
    if (!['start_review','approve','reject','needs_information','suspend'].includes(decision)) {
      return json(res, 400, { error: 'Choose a valid product review action.' });
    }
    if (['reject','needs_information','suspend'].includes(decision) && (reason.length < 5 || reason.length > 500)) {
      return json(res, 400, { error: 'Enter a reason between 5 and 500 characters.' });
    }
    if (reason.length > 500) return json(res, 400, { error: 'Reason must be 500 characters or fewer.' });

    const response = await supa('/rest/v1/rpc/admin_review_supplier_product_listing', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        p_listing_id: listingId,
        p_admin_id: admin.user.id,
        p_decision: decision,
        p_reason: reason
      })
    }, true);
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 400);
      const status = /not found/i.test(detail) ? 404 :
        /current state|start review|must remain verified|active subscription/i.test(detail) ? 409 : 400;
      return json(res, status, { error: detail || 'Supplier product review action failed.' });
    }
    return json(res, 200, { result: await response.json() });
  } catch (error) {
    return json(res, 400, { error: error.message || 'Supplier product review action failed.' });
  }
};
