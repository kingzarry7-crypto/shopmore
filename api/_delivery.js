function normalizeStateKey(value) {
  const key = String(value || '').trim().replace(/\\s+/g, ' ').toLowerCase();
  return ['abuja', 'abuja (fct)', 'federal capital territory', 'federal capital territory (abuja)'].includes(key) ? 'fct' : key;
}

function calculateDeliveryFees(items, productMap, city, state, settings, subtotal) {
  const groups = new Map();
  const cityKey = String(city || '').trim().replace(/\\s+/g, ' ').toLowerCase();
  const stateKey = normalizeStateKey(state);
  const areas = Array.isArray(settings && settings.delivery_areas) ? settings.delivery_areas : [];
  const cityArea = areas.find(area => area && String(area.city || '').trim().replace(/\\s+/g, ' ').toLowerCase() === cityKey && normalizeStateKey(area.state) === stateKey);
  const cityRate = cityArea && cityArea.fee != null ? Number(cityArea.fee) : null;
  const defaultFee = Number.isSafeInteger(Number(settings && settings.shipping_fee)) ? Number(settings.shipping_fee) : 2000;
  (Array.isArray(items) ? items : []).forEach(item => {
    const product = productMap.get(String(item.product_id));
    const productOrigin = product && product.shipping_origin;
    const origin = productOrigin === 'nigeria' || productOrigin === 'overseas' ? productOrigin : 'unclassified';
    const configuredDays = Number(product && product.estimated_delivery_days != null ? product.estimated_delivery_days : item.estimated_delivery_days);
    const days = Number.isInteger(configuredDays) && configuredDays > 0
      ? configuredDays : origin === 'overseas' ? 10 : origin === 'nigeria' ? 3 : null;
    const configuredFee = origin === 'unclassified'
      ? (cityRate == null ? defaultFee : cityRate)
      : product && product.delivery_fee != null ? Number(product.delivery_fee)
      : cityRate != null ? cityRate : origin === 'nigeria' ? 2000 : defaultFee;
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
  const local = groups.get('nigeria'), overseas = groups.get('overseas'), unknown = groups.get('unclassified');
  const estimateParts = [];
  if (local) estimateParts.push('Local items: ' + (local.days === 3 ? 'within 72 hours' : local.days === 1 ? 'within 1 day' : 'within ' + local.days + ' days'));
  if (overseas) estimateParts.push('International items: approximately ' + (overseas.days === 1 ? '1 day' : overseas.days + ' days'));
  if (unknown) estimateParts.push('Other items: delivery time to be confirmed');
  const deliveryEstimate = estimateParts.join(' · ') || 'To be confirmed';
  const deliveryMethod = local && overseas ? 'Local and international shipments'
    : overseas ? 'International shipment'
    : local ? 'Local delivery'
    : 'Standard delivery (origin not confirmed)';
  const deliveryOriginSummary = rows.map(group =>
    group.origin === 'nigeria' ? 'Local' : group.origin === 'overseas' ? 'International' : 'Origin to be confirmed'
  ).join(' + ') || 'To be confirmed';
  const deliveryFeeBreakdown = rows.map(group => ({
    shipping_origin: group.origin === 'unclassified' ? 'unknown' : group.origin,
    product_count: group.products,
    estimated_delivery_days: group.days || null,
    delivery_fee: freeShipping ? 0 : group.fee
  }));
  return { rawDeliveryFee, deliveryFee, deliveryEstimate, deliveryOriginSummary, deliveryMethod, deliveryFeeBreakdown, freeShipping };
}

module.exports = { calculateDeliveryFees };
