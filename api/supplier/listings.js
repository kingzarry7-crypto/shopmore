'use strict';

const { json, requireUser, supa } = require('../_supabase');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_IMAGES = 8;

function parseBody(req) {
  if (typeof req.body === 'string') return JSON.parse(req.body);
  return req.body || {};
}
function validImageUrl(value) {
  if (!value) return true;
  try {
    const url = new URL(String(value));
    return url.protocol === 'https:' && String(value).length <= 1000;
  } catch { return false; }
}
function validatePriceTiers(value, minimumOrderQuantity) {
  if (!Array.isArray(value) || value.length < 1 || value.length > 10) {
    throw new Error('Add between 1 and 10 wholesale price tiers.');
  }
  let previousQuantity = 0, previousPrice = null;
  return value.map((tier, index) => {
    const quantity = Number(tier && tier.minimum_quantity);
    const price = Number(tier && tier.unit_price);
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1000000 ||
        !Number.isFinite(price) || price <= 0 || price > 1000000000) {
      throw new Error('Each tier needs a valid minimum quantity and NGN unit price.');
    }
    if (index === 0 && quantity !== minimumOrderQuantity) {
      throw new Error('The first tier must start at the minimum order quantity.');
    }
    if (quantity <= previousQuantity) throw new Error('Wholesale quantities must increase.');
    if (previousPrice !== null && price > previousPrice) {
      throw new Error('A higher quantity tier cannot have a higher unit price.');
    }
    previousQuantity = quantity;
    previousPrice = price;
    return { minimum_quantity: quantity, unit_price: price };
  });
}
function isCurrentlyEligible(account) {
  return Boolean(account &&
    account.verification_status === 'verified' &&
    account.seller_status === 'active' &&
    account.subscription_status === 'active' &&
    account.current_period_end &&
    Date.parse(account.current_period_end) > Date.now());
}

module.exports = async function(req, res) {
  const session = await requireUser(req, res);
  if (!session) return;

  try {
    const accountResponse = await supa(
      '/rest/v1/seller_accounts?user_id=eq.' + encodeURIComponent(session.user.id) +
      '&select=user_id,business_name,seller_status,subscription_status,current_period_end,verification_status,trial_ends_at&limit=1',
      {}, true
    );
    if (!accountResponse.ok) throw new Error('Could not check your supplier account.');
    const account = (await accountResponse.json())[0] || null;
    if (!account) return json(res, 403, { error: 'Submit a supplier application before managing products.' });

    if (!isCurrentlyEligible(account)) {
      return json(res, 402, {
        error: 'Your 7-day supplier trial or paid subscription has ended. Update your subscription to unlock supplier tools.',
        subscription_required: true,
        trial_ends_at: account.trial_ends_at || null,
        upgrade_url: '/seller-dashboard.html'
      });
    }

    if (req.method === 'GET') {
      const response = await supa(
        '/rest/v1/supplier_product_listings?select=id,title,description,category,brand,sku,image_url,images,retail_price,minimum_order_quantity,available_quantity,status,review_note,submitted_at,reviewed_at,created_at,updated_at&supplier_id=eq.' +
        encodeURIComponent(session.user.id) + '&order=updated_at.desc&limit=100',
        {}, true
      );
      if (!response.ok) throw new Error('Could not load your supplier product drafts.');
      const listings = await response.json();
      let tiers = [];
      if (listings.length) {
        const ids = listings.map(row => '"' + String(row.id).replace(/"/g, '') + '"').join(',');
        const tierResponse = await supa(
          '/rest/v1/supplier_wholesale_price_tiers?select=id,listing_id,minimum_quantity,unit_price,sort_order&listing_id=in.(' +
          encodeURIComponent(ids) + ')&order=sort_order.asc',
          {}, true
        );
        if (!tierResponse.ok) throw new Error('Could not load wholesale price tiers.');
        tiers = await tierResponse.json();
      }
      const byListing = new Map();
      tiers.forEach(tier => {
        const list = byListing.get(tier.listing_id) || [];
        list.push(tier);
        byListing.set(tier.listing_id, list);
      });
      return json(res, 200, {
        listings: listings.map(row => ({ ...row, price_tiers: byListing.get(row.id) || [] })),
        can_submit: isCurrentlyEligible(account),
        supplier_status: {
          verification_status: account.verification_status,
          seller_status: account.seller_status,
          subscription_status: account.subscription_status,
          current_period_end: account.current_period_end
        },
        public_catalogue_enabled: true
      });
    }

    if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });

    const body = parseBody(req);
    const listingId = String(body.listingId || '').trim();
    const title = String(body.title || '').trim();
    const description = String(body.description || '').trim();
    const category = String(body.category || '').trim();
    const brand = String(body.brand || '').trim();
    const sku = String(body.sku || '').trim();
    const imageUrl = String(body.imageUrl || '').trim();
    const images = Array.isArray(body.images) ? body.images : [];
    const retailPrice = body.retailPrice === '' || body.retailPrice == null ? null : Number(body.retailPrice);
    const minimumOrderQuantity = Number(body.minimumOrderQuantity);
    const availableQuantity = Number(body.availableQuantity);
    const action = String(body.action || 'save_draft');

    if (listingId && !UUID_RE.test(listingId)) return json(res, 400, { error: 'Invalid product listing reference.' });
    if (title.length < 3 || title.length > 150) return json(res, 400, { error: 'Product title must be 3 to 150 characters.' });
    if (description.length < 10 || description.length > 2000) return json(res, 400, { error: 'Description must be 10 to 2,000 characters.' });
    if (category.length < 2 || category.length > 80) return json(res, 400, { error: 'Choose a valid product category.' });
    if (brand.length > 80 || sku.length > 100) return json(res, 400, { error: 'Brand or SKU is too long.' });
    if (!validImageUrl(imageUrl)) return json(res, 400, { error: 'Main product image must be a valid HTTPS URL.' });
    if (images.length > MAX_IMAGES || images.some(url => typeof url !== 'string' || !validImageUrl(url))) {
      return json(res, 400, { error: 'Use no more than 8 valid HTTPS product image URLs.' });
    }
    if (!Number.isSafeInteger(minimumOrderQuantity) || minimumOrderQuantity < 1 || minimumOrderQuantity > 1000000) {
      return json(res, 400, { error: 'Minimum order quantity must be between 1 and 1,000,000.' });
    }
    if (!Number.isSafeInteger(availableQuantity) || availableQuantity < 0 || availableQuantity > 1000000) {
      return json(res, 400, { error: 'Available quantity must be between 0 and 1,000,000.' });
    }
    if (retailPrice !== null && (!Number.isFinite(retailPrice) || retailPrice <= 0 || retailPrice > 1000000000)) return json(res, 400, { error: 'Retail selling price must be a valid NGN amount greater than zero.' });
    if (action === 'submit' && retailPrice === null) return json(res, 400, { error: 'Enter your retail selling price before publishing to the ShopMore homepage.' });
    if (!['save_draft', 'submit'].includes(action)) return json(res, 400, { error: 'Choose Save draft or Submit for review.' });

    let priceTiers;
    try { priceTiers = validatePriceTiers(body.priceTiers, minimumOrderQuantity); }
    catch (error) { return json(res, 400, { error: error.message }); }

    if (action === 'submit' && !isCurrentlyEligible(account)) {
      return json(res, 403, { error: 'Your business must be verified and your supplier subscription active before publishing products. You can save private drafts meanwhile.' });
    }
    if (action === 'submit' && availableQuantity < minimumOrderQuantity) {
      return json(res, 400, { error: 'Available quantity must cover your minimum order quantity before publishing.' });
    }

    const response = await supa('/rest/v1/rpc/save_supplier_product_listing_with_retail_price', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        p_supplier_id: session.user.id,
        p_listing_id: listingId || null,
        p_title: title,
        p_description: description,
        p_category: category,
        p_brand: brand,
        p_sku: sku,
        p_image_url: imageUrl,
        p_images: images,
        p_minimum_order_quantity: minimumOrderQuantity,
        p_available_quantity: availableQuantity,
        p_retail_price: retailPrice,
        p_price_tiers: priceTiers,
        p_action: action
      })
    }, true);
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 350);
      const status = /only drafts|not found|cannot be edited|active subscription|verified/i.test(detail) ? 409 : 400;
      return json(res, status, { error: detail || 'Could not save supplier product listing.' });
    }
    const result = await response.json();
    return json(res, action === 'submit' ? 201 : 200, {
      result,
      public_catalogue_enabled: result.status === 'approved' || result.retail_price_updated === true,
      message: result.retail_price_updated
        ? 'Your retail selling price has been updated on the ShopMore homepage.'
        : action === 'submit'
          ? 'Product submitted for admin review. After approval, it will appear in the ShopMore homepage with your retail selling price.'
          : 'Private product draft saved. It is not visible in the ShopMore homepage or wholesale marketplace.'
    });
  } catch (error) {
    return json(res, 400, { error: error.message || 'Supplier product request failed.' });
  }
};
