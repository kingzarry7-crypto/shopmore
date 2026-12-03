'use strict';

const { json, requireAdmin } = require('../../_supabase');
const { getCjClient } = require('./_client');
const { verifiedInventoryForVariant } = require('../../../lib/suppliers/cjdropshipping-client');

function quoteTotalUsd(option) {
  const explicit = Number(option && option.totalPostageFee);
  if (option && option.totalPostageFee !== null && option.totalPostageFee !== '' && Number.isFinite(explicit) && explicit >= 0) return explicit;
  const freight = Number(option && (option.logisticPrice ?? option.postage));
  if (!Number.isFinite(freight) || freight < 0) return null;
  const extras = ['taxesFee', 'clearanceOperationFee', 'tariff'].reduce((sum, key) => {
    const value = Number(option && option[key]);
    return sum + (Number.isFinite(value) && value > 0 ? value : 0);
  }, 0);
  return Math.round((freight + extras) * 100) / 100;
}

module.exports = async function(req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
  if (!process.env.CJ_API_KEY) {
    return json(res, 503, { error: 'CJdropshipping is not connected. Configure CJ_API_KEY as a backend secret.' });
  }
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const pid = String(body.product_id || '').trim();
    const vid = String(body.variant_id || '').trim();
    const origin = String(body.origin_country || '').trim().toUpperCase();
    const destination = String(body.destination_country || 'NG').trim().toUpperCase();
    const quantity = Number(body.quantity == null ? 1 : body.quantity);
    const exchangeRate = Number(body.exchange_rate);
    if (!pid || !vid) return json(res, 400, { error: 'Choose a CJ product and variant before requesting shipping.' });
    if (!/^[A-Z]{2}$/.test(origin) || !/^[A-Z]{2}$/.test(destination)) return json(res, 400, { error: 'Choose valid two-letter shipping origin and destination country codes.' });
    if (quantity !== 1) return json(res, 400, { error: 'ShopMore currently calculates one-unit landed costs. Request a quote for quantity 1.' });
    if (!Number.isFinite(exchangeRate) || exchangeRate <= 0 || exchangeRate > 100000000) return json(res, 400, { error: 'Enter a valid USD-to-NGN exchange rate.' });

    const client = getCjClient();
    const details = await client.getProductDetails({ productId: pid, countryCode: origin });
    const variant = (Array.isArray(details.product.variants) ? details.product.variants : []).find(item => String(item.vid) === vid);
    if (!variant) return json(res, 404, { error: 'That CJ variant is not available for the selected product.' });
    const liveInventory = await client.getInventoryByProductId({ productId: pid });
    const available = verifiedInventoryForVariant(liveInventory.inventory, vid, origin);
    if (available === null || available < quantity) {
      return json(res, 409, { error: 'CJ does not report enough verified real-time stock in that shipping origin.' });
    }

    const result = await client.calculateFreight({
      startCountryCode: origin,
      endCountryCode: destination,
      variantId: vid,
      quantity,
      zip: body.destination_postcode
    });
    const quotes = result.options.map(option => {
      const usd = quoteTotalUsd(option);
      if (usd === null) return null;
      return {
        name: String(option.logisticName || option.option?.enName || option.channel?.enName || 'Shipping'),
        delivery_estimate: String(option.logisticAging || option.arrivalTime || ''),
        cost_usd: usd,
        cost_ngn: Math.ceil(usd * exchangeRate * 100) / 100,
        currency: 'USD'
      };
    }).filter(Boolean).sort((a, b) => a.cost_usd - b.cost_usd);
    return json(res, 200, {
      supplier: 'cjdropshipping',
      product_id: pid,
      variant_id: vid,
      origin_country: origin,
      destination_country: destination,
      quantity,
      exchange_rate: exchangeRate,
      quotes,
      quote_only: true,
      no_order_created: true,
      request_id: result.request_id,
      inventory_request_id: liveInventory.request_id
    });
  } catch (error) {
    return json(res, 502, { error: error.message || 'CJdropshipping shipping quote failed.' });
  }
};

module.exports.quoteTotalUsd = quoteTotalUsd;
