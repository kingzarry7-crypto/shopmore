'use strict';

const { json, requireAdmin, supa } = require('../_supabase');
const { PROVIDERS, normalizeSupplierProduct } = require('../../lib/suppliers/registry');

const MAX_BATCH = 100;

module.exports = async function(req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const supplier = String(body.supplier || '').trim().toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(PROVIDERS, supplier)) {
      return json(res, 400, { error: 'Choose AliExpress, CJdropshipping or Alibaba.' });
    }
    if (!Array.isArray(body.products) || body.products.length < 1 || body.products.length > MAX_BATCH) {
      return json(res, 400, { error: 'Send between 1 and 100 supplier products per batch.' });
    }

    const exchangeRate = Number(body.exchange_rate);
    if (!Number.isFinite(exchangeRate) || exchangeRate <= 0 || exchangeRate > 100000000) {
      return json(res, 400, { error: 'Enter a valid currency-to-NGN exchange rate.' });
    }

    const rows = body.products.map(record => {
      const normalized = normalizeSupplierProduct(supplier, record, {
        exchangeRate,
        currency: body.currency,
        defaultCategory: body.default_category
      });
      const rawSize = Buffer.byteLength(JSON.stringify(normalized.raw_data || {}), 'utf8');
      if (rawSize > 30000) throw new Error('A supplier product record is too large to import.');
      return normalized;
    });

    const response = await supa('/rest/v1/product_import_drafts?on_conflict=supplier,supplier_product_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=ignore-duplicates,return=representation' },
      body: JSON.stringify(rows)
    }, true);
    if (!response.ok) {
      throw new Error('Could not save supplier products to the review queue: ' + (await response.text()).slice(0, 220));
    }

    const inserted = await response.json();
    return json(res, 201, {
      supplier,
      received: rows.length,
      imported: inserted.length,
      skipped_duplicates: rows.length - inserted.length,
      status: 'pending_review',
      published: false
    });
  } catch (error) {
    return json(res, 400, { error: error.message || 'Supplier product import failed.' });
  }
};
