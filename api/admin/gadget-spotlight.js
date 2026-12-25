const { json, requireAdmin, supa } = require('../_supabase');

function parseSelection(body) {
  const ids = body && body.productIds;
  if (!Array.isArray(ids)) throw new Error('Choose up to three gadget products');
  const unique = [...new Set(ids.map(value => String(value || '').trim()).filter(Boolean))];
  if (unique.length > 3) throw new Error('Gadget Spotlight can show up to three products');
  if (unique.some(id => id.length > 120)) throw new Error('A selected product ID is invalid');
  return unique;
}

module.exports = async function (req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  try {
    if (req.method === 'GET') {
      const result = await supa('/rest/v1/store_settings?id=eq.1&select=gadget_spotlight_enabled,gadget_spotlight_product_ids', {}, true);
      if (!result.ok) throw new Error('Could not load Gadget Spotlight settings');
      const row = (await result.json())[0] || {};
      return json(res, 200, {
        enabled: row.gadget_spotlight_enabled !== false,
        productIds: Array.isArray(row.gadget_spotlight_product_ids) ? row.gadget_spotlight_product_ids.map(String) : null
      });
    }
    if (req.method !== 'POST' && req.method !== 'PUT' && req.method !== 'PATCH') return json(res, 405, { error: 'Method not allowed' });
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const productIds = parseSelection(body);
    const enabled = body.enabled === true || body.enabled === 'true';
    if (productIds.length) {
      const filter = productIds.map(id => '"' + id.replace(/"/g, '') + '"').join(',');
      const products = await supa('/rest/v1/products?select=id,active,stock,category,title,description,product_variants(stock,active)&id=in.(' + encodeURIComponent(filter) + ')', {}, true);
      if (!products.ok) throw new Error('Could not verify selected products');
      const rows = await products.json();
      const byId = new Map(rows.map(row => [String(row.id), row]));
      for (const id of productIds) {
        const product = byId.get(id);
        if (!product || product.active !== true) throw new Error('One selected product is no longer active. Refresh the list and choose again.');
        const text = [product.title, product.category, product.description].filter(Boolean).join(' ');
        if (!/phone|smartphone|iphone|android|laptop|notebook|tablet|ipad|camera|smartwatch|watch|earbuds|headphones|headset|speaker|power bank|charger|electronics|gaming|console|projector|monitor|keyboard|mouse|gadget/i.test(text)) {
          throw new Error('Only gadget and electronics products can be selected');
        }
        const variants = Array.isArray(product.product_variants) ? product.product_variants : [];
        const inStock = variants.length ? variants.some(variant => variant && variant.active !== false && Number(variant.stock) > 0) : Number(product.stock || 0) > 0;
        if (!inStock) throw new Error('Selected products must be in stock');
      }
    }
    const update = await supa('/rest/v1/store_settings?id=eq.1', {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        gadget_spotlight_enabled: enabled,
        gadget_spotlight_product_ids: productIds,
        updated_by: admin.user.id,
        updated_at: new Date().toISOString()
      })
    }, true);
    if (!update.ok) throw new Error('Could not save Gadget Spotlight settings');
    if (!(await update.json()).length) throw new Error('Store settings row is missing');
    return json(res, 200, { enabled, productIds, saved: true });
  } catch (error) {
    return json(res, 400, { error: error.message || 'Gadget Spotlight request failed' });
  }
};
