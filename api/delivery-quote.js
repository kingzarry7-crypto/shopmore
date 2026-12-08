const { json, supa } = require('./_supabase');

module.exports = async function (req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const rawItems = Array.isArray(body.items) ? body.items : [];
    if (!rawItems.length || rawItems.length > 50) {
      return json(res, 400, { error: 'Add between 1 and 50 products to calculate delivery' });
    }
    const items = rawItems.map(item => ({
      product_id: String(item && (item.product_id || item.id) || '').trim(),
      variant_id: String(item && item.variant_id || '').trim(),
      quantity: Number(item && (item.quantity == null ? item.qty : item.quantity))
    }));
    if (items.some(item => !item.product_id || item.product_id.length > 150 ||
      !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 20)) {
      return json(res, 400, { error: 'Delivery quote products or quantities are invalid' });
    }
    const productIds = Array.from(new Set(items.map(item => item.product_id)));
    const filter = productIds.map(id => '"' + id.replace(/"/g, '') + '"').join(',');
    const productsResponse = await supa(
      '/rest/v1/products?id=in.(' + encodeURIComponent(filter) + ')&active=eq.true&select=id,price',
      {}, true
    );
    if (!productsResponse.ok) throw new Error('Could not verify products for delivery');
    const products = await productsResponse.json();
    const productMap = new Map(products.map(product => [String(product.id), product]));
    if (productMap.size !== productIds.length) throw new Error('A product in your cart is no longer available');

    const variantResponse = await supa(
      '/rest/v1/product_variants?select=id,product_id,price,active&product_id=in.(' + encodeURIComponent(filter) + ')',
      {}, true
    );
    if (!variantResponse.ok) throw new Error('Could not verify product options for delivery');
    const variants = await variantResponse.json();
    const variantMap = new Map();
    const variantsByProduct = new Map();
    variants.forEach(variant => {
      variantMap.set(String(variant.id), variant);
      const list = variantsByProduct.get(String(variant.product_id)) || [];
      list.push(variant);
      variantsByProduct.set(String(variant.product_id), list);
    });

    let verifiedSubtotal = 0;
    for (const item of items) {
      const product = productMap.get(item.product_id);
      const variant = item.variant_id ? variantMap.get(item.variant_id) : null;
      if (item.variant_id && (!variant || String(variant.product_id) !== item.product_id || variant.active === false)) {
        throw new Error('The selected product option is no longer available');
      }
      if (!item.variant_id && (variantsByProduct.get(item.product_id) || []).some(option => option.active !== false)) {
        throw new Error('Choose an available option for ' + String(product.title || 'this product'));
      }
      const unitPrice = variant ? Number(variant.price) : Number(product.price);
      if (!Number.isFinite(unitPrice) || unitPrice <= 0) throw new Error('A product price is invalid');
      verifiedSubtotal += unitPrice * item.quantity;
    }

    const city = String(body.city || '').trim().slice(0, 100);
    const state = String(body.state || '').trim().slice(0, 100);
    if (!city || !state) return json(res, 400, { error: 'Enter your delivery city and state' });
    if (!Number.isFinite(verifiedSubtotal) || verifiedSubtotal < 0 || verifiedSubtotal > 1000000000) {
      return json(res, 400, { error: 'Product subtotal is invalid' });
    }

    // Use the same database quote routine called by atomic order creation.
    // Subtotal is re-calculated from live catalog prices above, never trusted
    // from the browser. Product IDs are de-duplicated by the database quote.
    const response = await supa('/rest/v1/rpc/calculate_shopmore_delivery_quote', {
      method: 'POST',
      body: JSON.stringify({
        p_items: productIds.map(product_id => ({ product_id })),
        p_city: city,
        p_state: state,
        p_subtotal: verifiedSubtotal
      })
    }, true);
    if (!response.ok) {
      const detail = await response.text();
      throw new Error('Delivery quote could not be calculated (' + response.status + '): ' + detail.slice(0, 180));
    }
    const quote = await response.json();
    if (!quote || !Number.isFinite(Number(quote.delivery_fee)) || Number(quote.delivery_fee) < 0) {
      throw new Error('Delivery quote returned an invalid amount');
    }
    return json(res, 200, { quote, verified_subtotal: verifiedSubtotal });
  } catch (error) {
    return json(res, 400, { error: error.message || 'Delivery quote unavailable' });
  }
};
