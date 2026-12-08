'use strict';

const { json, requireAdmin, supa } = require('../_supabase');
const { notifyUsers } = require('../_push');
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ALLOWED_STATUSES = new Set(['draft','pending','under_review','approved','rejected','needs_information','suspended']);

function queryValue(req, key) {
  if (req.query && req.query[key] !== undefined) return String(req.query[key]);
  try { return new URL(req.url, 'https://shopmore.invalid').searchParams.get(key) || ''; }
  catch { return ''; }
}
function inFilter(ids) {
  return ids.map(id => '"' + String(id).replace(/"/g, '') + '"').join(',');
}
async function fetchAllRows(path, label) {
  const rows=[];
  for(let offset=0;offset<100000;offset+=1000){
    const response=await supa(path+'&limit=1000&offset='+offset,{},true);
    if(!response.ok)throw new Error('Could not load '+label+'.');
    const page=await response.json();rows.push(...page);
    if(page.length<1000)break;
  }
  return rows;
}

module.exports = async function(req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  if (req.method === 'GET') {
    const rawStatus = queryValue(req, 'status') || 'all';
    const selected = rawStatus === 'all' ? [] : rawStatus.split(',').map(value => value.trim()).filter(Boolean);
    if (selected.length > ALLOWED_STATUSES.size || selected.some(status => !ALLOWED_STATUSES.has(status))) {
      return json(res, 400, { error: 'Choose valid supplier product listing statuses.' });
    }
    try {
      const [accounts,allListings] = await Promise.all([
        fetchAllRows('/rest/v1/seller_accounts?select=user_id,business_name,business_category,business_description,business_address,contact_phone,cac_registration_number,business_registration_type,verification_status,seller_status,subscription_status,current_period_end,selected_plan_id,created_at&order=created_at.desc','supplier business profiles'),
        fetchAllRows('/rest/v1/supplier_product_listings?select=id,supplier_id,title,description,category,brand,sku,image_url,images,retail_price,minimum_order_quantity,available_quantity,status,review_note,submitted_at,reviewed_at,created_at,updated_at&order=updated_at.desc','supplier product listings')
      ]);
      const listings = selected.length ? allListings.filter(row => selected.includes(String(row.status))) : allListings;
      const supplierIds = accounts.map(row => String(row.user_id));
      const listingIds = listings.map(row => String(row.id));
      const profileBatches = [];
      for (let index=0; index<supplierIds.length; index+=100) {
        profileBatches.push(supa('/rest/v1/profiles?select=id,email,phone,full_name,avatar_url&id=in.(' + encodeURIComponent(inFilter(supplierIds.slice(index,index+100))) + ')', {}, true));
      }
      const tierBatches = [];
      for (let index=0; index<listingIds.length; index+=100) {
        tierBatches.push(supa('/rest/v1/supplier_wholesale_price_tiers?select=id,listing_id,minimum_quantity,unit_price,sort_order&listing_id=in.(' + encodeURIComponent(inFilter(listingIds.slice(index,index+100))) + ')&order=sort_order.asc', {}, true));
      }
      const [profileResponses,tierResponses] = await Promise.all([Promise.all(profileBatches),Promise.all(tierBatches)]);
      if (profileResponses.some(response=>!response.ok) || tierResponses.some(response=>!response.ok)) {
        throw new Error('Could not load supplier profile or wholesale pricing details.');
      }
      const profileRows = [];
      for (const response of profileResponses) profileRows.push(...await response.json());
      const profiles = new Map(profileRows.map(row => [String(row.id), row]));
      const supplierMap = new Map(accounts.map(row => {
        const profile = profiles.get(String(row.user_id)) || {};
        return [String(row.user_id), {
          ...row,
          profile: {
            full_name: profile.full_name || '',
            email: profile.email || '',
            phone: profile.phone || '',
            avatar_url: profile.avatar_url || ''
          },
          product_count: 0
        }];
      }));
      const tiers = [];
      for (const response of tierResponses) tiers.push(...await response.json());
      const tierMap = new Map();
      tiers.forEach(tier => {
        const rows = tierMap.get(String(tier.listing_id)) || [];
        rows.push(tier);
        tierMap.set(String(tier.listing_id), rows);
      });
      allListings.forEach(row => {
        const supplier = supplierMap.get(String(row.supplier_id));
        if (supplier) supplier.product_count++;
      });
      return json(res, 200, {
        suppliers: [...supplierMap.values()],
        listings: listings.map(row => ({
          ...row,
          supplier: supplierMap.get(String(row.supplier_id)) || null,
          price_tiers: tierMap.get(String(row.id)) || []
        }))
      });
    } catch (error) {
      console.error('ShopMore supplier catalogue admin view failed:', error.message);
      return json(res, 503, { error: error.message || 'Could not load supplier catalogue.' });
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
      return json(res, 400, { error: 'Choose a valid product moderation action.' });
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
      return json(res, status, { error: detail || 'Supplier product moderation failed.' });
    }
    const result = await response.json();
    let messageSent = null;
    let messageError = '';
    if (['needs_information','suspend','reject'].includes(decision)) {
      const listingResponse = await supa('/rest/v1/supplier_product_listings?select=supplier_id,title&id=eq.' + encodeURIComponent(listingId) + '&limit=1', {}, true);
      if (listingResponse.ok) {
        const listing = (await listingResponse.json())[0];
        if (listing) {
          const title = decision === 'suspend' ? 'Your product has been unpublished' :
            decision === 'needs_information' ? 'Please update your product listing' : 'An update is required for your product';
          const bodyText = 'ShopMore admin reviewed "' + String(listing.title || 'your product').slice(0,150) + '".\n\n' +
            (reason || 'Please review and update your product listing to meet ShopMore marketplace standards.') +
            '\n\nOpen your Supplier Product Catalogue to make the requested changes and publish again.';
          const saved = await supa('/rest/v1/messages', {
            method: 'POST',
            headers: { Prefer: 'return=minimal' },
            body: JSON.stringify([{user_id:listing.supplier_id,title,body:bodyText,category:'warning',created_by:admin.user.id}])
          }, true);
          messageSent = saved.ok;
          if (!saved.ok) messageError = (await saved.text()).slice(0,180);
          if (saved.ok) {
            try {
              await notifyUsers([listing.supplier_id], {
                title: 'ShopMore · ' + title,
                body: bodyText.slice(0,180),
                url: '/#/account/inbox',
                tag: 'supplier-listing-' + listingId + '-' + decision
              });
            } catch (pushError) {
              console.warn('Supplier inbox message saved; push delivery failed:', pushError.message);
            }
          }
        } else {
          messageSent = false;
          messageError = 'The supplier product could not be found for inbox messaging.';
        }
      } else {
        messageSent = false;
        messageError = 'The product status changed, but its supplier message could not be prepared.';
      }
    }
    return json(res, 200, { result, message_sent: messageSent, message_error: messageError || undefined });
  } catch (error) {
    return json(res, 400, { error: error.message || 'Supplier product moderation failed.' });
  }
};
