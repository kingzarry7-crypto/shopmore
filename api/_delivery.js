const { resolveDeliveryFee } = require('./_store-settings');

function calculateDeliveryFees(items, productMap, city, state, settings, subtotal) {
  const groups = new Map();
  (Array.isArray(items) ? items : []).forEach(item => {
    const product = productMap.get(String(item.product_id));
    const productOrigin = product && product.shipping_origin;
    const origin = productOrigin === 'nigeria' || productOrigin === 'overseas' ? productOrigin : 'unclassified';
    const configuredDays = Number(product && product.estimated_delivery_days != null ? product.estimated_delivery_days : item.estimated_delivery_days);
    const days = Number.isInteger(configuredDays) && configuredDays > 0
      ? configuredDays : origin === 'overseas' ? 10 : origin === 'nigeria' ? 3 : null;
    const configuredFee = product && product.product_delivery_fee != null
      ? Number(product.product_delivery_fee) : resolveDeliveryFee(city, state, settings);
    if (!Number.isSafeInteger(configuredFee) || configuredFee < 0) {
      throw new Error('Delivery fee configuration is invalid for ' + (product && product.title || 'a cart product'));
    }
    const group = groups.get(origin) || { origin, fee: 0, days: null, products: 0 };
    group.fee = Math.max(group.fee, configuredFee);
    if (days != null) group.days = Math.max(group.days || 0, days);
    group.products += 1;
    groups.set(origin, group);
  });
  const rows = Array.from(groups.values());
  const rawDeliveryFee = rows.reduce((sum, group) => sum + group.fee, 0);
  const freeShippingFrom = Number(settings && settings.free_shipping_from);
  const freeShipping = Number.isSafeInteger(freeShippingFrom) && freeShippingFrom >= 0 && Number(subtotal) >= freeShippingFrom;
  const deliveryFee = freeShipping ? 0 : rawDeliveryFee;
  const deliveryFeeBreakdown = rows.map(group => ({
    origin: group.origin, fee: freeShipping ? 0 : group.fee, products: group.products
  }));
  const deliveryEstimate = rows.map(group => {
    if (group.origin === 'nigeria') return group.days === 3 ? 'Within 72 hours' : 'Within ' + group.days + (group.days === 1 ? ' day' : ' days');
    if (group.origin === 'overseas') return 'Approximately ' + group.days + (group.days === 1 ? ' day' : ' days');
    return 'To be confirmed by ShopMore';
  }).filter(Boolean).filter((value, index, list) => list.indexOf(value) === index).join(' · ') || 'To be confirmed by ShopMore';
  const deliveryOriginSummary = rows.map(group =>
    group.origin === 'nigeria' ? 'Local' : group.origin === 'overseas' ? 'International' : 'Origin to be confirmed'
  ).join(' + ') || 'To be confirmed';
  return { rawDeliveryFee, deliveryFee, deliveryEstimate, deliveryOriginSummary, deliveryFeeBreakdown, freeShipping };
}

module.exports = { calculateDeliveryFees };
