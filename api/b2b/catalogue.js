'use strict';

const { json, requireUser, supa } = require('../_supabase');

module.exports = async function(req, res) {
  const session = await requireUser(req, res);
  if (!session) return;
  if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed' });

  try {
    const now = new Date().toISOString();
    const supplierResponse = await supa(
      '/rest/v1/seller_accounts?select=user_id,business_name,business_category,selected_plan_id' +
      '&verification_status=eq.verified&seller_status=eq.active&subscription_status=eq.active' +
      '&current_period_end=gt.' + encodeURIComponent(now) +
      '&selected_plan_id=not.is.null&order=business_name.asc&limit=300',
      {},
      true
    );
    if (!supplierResponse.ok) throw new Error('Could not load verified wholesale suppliers.');
    const accounts = await supplierResponse.json();
    if (!accounts.length) {
      return json(res, 200, {
        suppliers: [], total_listings: 0, has_more: false,
        payment_enabled: false, stock_reservation_enabled: false
      });
    }

    const planResponse = await supa(
      '/rest/v1/supplier_subscription_plans?select=id&active=eq.true&limit=50',
      {},
      true
    );
    if (!planResponse.ok) throw new Error('Could not check active supplier plans.');
    const activePlanIds = new Set((await planResponse.json()).map(plan => String(plan.id)));
    const suppliers = accounts.filter(account => activePlanIds.has(String(account.selected_plan_id)));
    if (!suppliers.length) {
      return json(res, 200, {
        suppliers: [], total_listings: 0, has_more: false,
        payment_enabled: false, stock_reservation_enabled: false
      });
    }

    const supplierIds = suppliers.map(row => String(row.user_id));
    const supplierFilter = supplierIds.map(id => id.replace(/[^0-9a-f-]/gi, '')).join(',');
    const listingResponse = await supa(
      '/rest/v1/supplier_product_listings?select=id,supplier_id,title,description,category,brand,image_url,images,minimum_order_quantity,available_quantity,created_at' +
      '&supplier_id=in.(' + encodeURIComponent(supplierFilter) + ')' +
      '&status=eq.approved&available_quantity=gt.0&order=created_at.desc&limit=500',
      {},
      true
    );
    if (!listingResponse.ok) throw new Error('Could not load approved wholesale products.');
    const listings = await listingResponse.json();
    if (!listings.length) {
      return json(res, 200, {
        suppliers: [], total_listings: 0, has_more: false,
        payment_enabled: false, stock_reservation_enabled: false
      });
    }

    const listingIds = listings.map(row => String(row.id).replace(/[^0-9a-f-]/gi, ''));
    const tierResponse = await supa(
      '/rest/v1/supplier_wholesale_price_tiers?select=listing_id,minimum_quantity,unit_price,sort_order' +
      '&listing_id=in.(' + encodeURIComponent(listingIds.join(',')) + ')&order=sort_order.asc',
      {},
      true
    );
    if (!tierResponse.ok) throw new Error('Could not load wholesale quantity prices.');
    const tiers = await tierResponse.json();
    const tierMap = new Map();
    tiers.forEach(tier => {
      const list = tierMap.get(String(tier.listing_id)) || [];
      list.push({
        minimum_quantity: Number(tier.minimum_quantity),
        unit_price: Number(tier.unit_price)
      });
      tierMap.set(String(tier.listing_id), list);
    });

    const supplierMap = new Map(suppliers.map(account => [String(account.user_id), {
      id: String(account.user_id),
      business_name: String(account.business_name || 'Verified ShopMore supplier'),
      business_category: String(account.business_category || ''),
      listings: []
    }]));
    listings.forEach(listing => {
      const supplier = supplierMap.get(String(listing.supplier_id));
      if (!supplier) return;
      supplier.listings.push({
        id: String(listing.id),
        title: String(listing.title || ''),
        description: String(listing.description || ''),
        category: String(listing.category || ''),
        brand: String(listing.brand || ''),
        image_url: /^https:\/\//i.test(String(listing.image_url || '')) ? String(listing.image_url) : '',
        images: Array.isArray(listing.images) ? listing.images.filter(url => typeof url === 'string' && /^https:\/\//i.test(url)).slice(0, 8) : [],
        minimum_order_quantity: Number(listing.minimum_order_quantity),
        available_quantity: Number(listing.available_quantity),
        price_tiers: tierMap.get(String(listing.id)) || []
      });
    });

    const visibleSuppliers = [...supplierMap.values()].filter(supplier => supplier.listings.length);
    const totalListings = visibleSuppliers.reduce((total, supplier) => total + supplier.listings.length, 0);
    return json(res, 200, {
      suppliers: visibleSuppliers,
      total_listings: totalListings,
      has_more: listings.length === 500,
      payment_enabled: false,
      stock_reservation_enabled: false
    });
  } catch (error) {
    return json(res, 503, { error: error.message || 'Wholesale marketplace is temporarily unavailable.' });
  }
};
