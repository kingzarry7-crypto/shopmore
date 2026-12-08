const { json, requireUser, supa, adminEmails } = require('./_supabase');
const { notifyUsers } = require('./_push');
const { cleanupExpiredOrders } = require('./_cleanup');
const { loadStoreSettings, isDeliveryAreaSupported, resolveDeliveryFee } = require('./_store-settings');

async function loadCheckoutProducts(items) {
  const ids = Array.from(new Set(items.map(function (item) { return String(item.id || '').trim(); }).filter(Boolean)));
  if (!ids.length) throw new Error('Invalid cart item');
  const filter = ids.map(function (id) { return '"' + id.replace(/"/g, '') + '"'; }).join(',');
  const productResponse = await supa('/rest/v1/products?id=in.(' + encodeURIComponent(filter) + ')&active=eq.true&select=id,title,category,price,stock,seller_id,shipping_origin,estimated_delivery_days,product_delivery_fee', {}, true);
  if (!productResponse.ok) throw new Error('Could not load products');
  const products = await productResponse.json();
  const productMap = new Map(products.map(function (product) { return [String(product.id), product]; }));
  const variantsByProduct = new Map();
  const variantMap = new Map();
  if (products.length) {
    const productVariantFilter = products.map(function (product) { return '"' + String(product.id).replace(/"/g, '') + '"'; }).join(',');
    const variantsResponse = await supa('/rest/v1/product_variants?select=id,product_id,sku,attributes,price,stock,active&product_id=in.(' + encodeURIComponent(productVariantFilter) + ')', {}, true);
    if (!variantsResponse.ok) throw new Error('Could not verify the selected product options');
    const variants = await variantsResponse.json();
    variants.forEach(function (variant) {
      variantMap.set(String(variant.id), variant);
      const list = variantsByProduct.get(String(variant.product_id)) || [];
      list.push(variant);
      variantsByProduct.set(String(variant.product_id), list);
    });
  }
  return { productMap, variantMap, variantsByProduct };
}

module.exports = async function (req, res) {
  const session = await requireUser(req, res);
  if (!session) return;

  try {
    await cleanupExpiredOrders().catch(function () {});

    if (req.method === 'PATCH') {
      return json(res, 410, { error: 'Payment-reference submissions are no longer accepted. Complete checkout through Flutterwave’s secure hosted payment page.' });
    }

    if (req.method === 'GET') {
      const r = await supa(
        '/rest/v1/orders?user_id=eq.' +
          encodeURIComponent(session.user.id) +
          '&select=*,order_items(*)&order=created_at.desc',
        {},
        true
      );
      if (!r.ok) throw new Error('Could not load orders');
      return json(res, 200, { orders: await r.json() });
    }

    if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });

    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const items = Array.isArray(body.items) ? body.items : [];
    if (!items.length || items.length > 50) return json(res, 400, { error: 'Cart is empty' });

    const storeSettings = await loadStoreSettings(supa);
    const paymentMethod = String(body.paymentMethod || '').toLowerCase();
    const paymentProvider = String(body.paymentProvider || '').toLowerCase();
    if (paymentMethod !== 'flutterwave' || paymentProvider !== 'flutterwave') {
      throw new Error('Flutterwave is the only supported checkout payment provider. Please choose Flutterwave to complete your payment.');
    }

    const customer = body.customer || {};
    const required = ['firstName', 'lastName', 'phone', 'email', 'address', 'city', 'state'];
    for (var ki = 0; ki < required.length; ki++) {
      var k = required[ki];
      if (!String(customer[k] || '').trim()) throw new Error('Missing customer field: ' + k);
    }
    if (!isDeliveryAreaSupported(customer.city, customer.state, storeSettings.delivery_areas)) {
      throw new Error('Sorry, we do not deliver to this city and state yet. Please contact support for assistance.');
    }

    const couponCode = String(body.couponCode || '').trim().toUpperCase();
    if (couponCode && !/^[A-Z0-9_-]{3,32}$/.test(couponCode)) throw new Error('Enter a valid coupon code');

    // Preflight catalog and option checks provide clear checkout errors. The
    // database RPC repeats every check under row locks and remains authoritative.
    const catalog = await loadCheckoutProducts(items);
    const productMap = catalog.productMap;
    const variantMap = catalog.variantMap;
    const variantsByProduct = catalog.variantsByProduct;
    const orderItems = items.map(function (item) {
      const p = productMap.get(String(item.id || '').trim());
      const qty = Number(item.qty);
      if (!p || !Number.isInteger(qty) || qty < 1 || qty > 20) throw new Error('Invalid cart item');
      const variantId = String(item.variantId || '').trim();
      const variant = variantId ? variantMap.get(variantId) : null;
      if (variantId && (!variant || String(variant.product_id) !== String(p.id) || variant.active === false)) {
        throw new Error('The selected product option is no longer available. Please refresh the product page.');
      }
      if (!variantId && (variantsByProduct.get(String(p.id)) || []).length) {
        throw new Error('Choose an available option for ' + p.title);
      }
      if (variant) {
        if (qty > Number(variant.stock || 0)) throw new Error(p.title + ' has only ' + Number(variant.stock || 0) + ' of that option left');
      } else if (Number.isFinite(Number(p.stock)) && qty > Number(p.stock)) {
        throw new Error(p.title + ' has only ' + p.stock + ' left in stock');
      }
      return {
        product_id: String(item.id || '').trim(),
        variant_id: variant ? String(variant.id) : null,
        quantity: Number(item.qty),
        size: String(item.size || '').slice(0, 40),
        color: String(item.color || '').slice(0, 40),
        shipping_origin: p.shipping_origin || null,
        estimated_delivery_days: p.estimated_delivery_days == null ? null : Number(p.estimated_delivery_days),
        product_delivery_fee_snapshot: p.product_delivery_fee == null ? null : Number(p.product_delivery_fee)
      };
    });

    const verifiedCartSubtotal = orderItems.reduce(function (sum, item) {
      const product = productMap.get(String(item.product_id));
      const variant = item.variant_id ? variantMap.get(String(item.variant_id)) : null;
      const unitPrice = variant && variant.price != null && Number.isFinite(Number(variant.price)) ? Number(variant.price) : Number(product && product.price || 0);
      return sum + unitPrice * Number(item.quantity || 0);
    }, 0);
    const minimumOrderEnabled = storeSettings.minimum_order_enabled !== false;
    const minimumOrderAmount = Number.isSafeInteger(Number(storeSettings.minimum_order_amount)) && Number(storeSettings.minimum_order_amount) >= 0
      ? Number(storeSettings.minimum_order_amount) : 15000;
    if (minimumOrderEnabled && verifiedCartSubtotal < minimumOrderAmount) {
      throw new Error('ShopMore checkout requires a products subtotal of at least ₦' + minimumOrderAmount.toLocaleString('en-NG') + '. Add ₦' + (minimumOrderAmount - verifiedCartSubtotal).toLocaleString('en-NG') + ' more to continue.');
    }

    const paymentExpiresAt = new Date(Date.now() + 20 * 60 * 1000).toISOString();
    const deliveryGroups = new Map();
    orderItems.forEach(function (item) {
      const product = productMap.get(String(item.product_id));
      const origin = item.shipping_origin === 'nigeria' || item.shipping_origin === 'overseas' ? item.shipping_origin : 'unclassified';
      const days = Number.isInteger(Number(item.estimated_delivery_days)) && Number(item.estimated_delivery_days) > 0
        ? Number(item.estimated_delivery_days) : origin === 'overseas' ? 10 : origin === 'nigeria' ? 3 : null;
      const configuredFee = product && product.product_delivery_fee != null ? Number(product.product_delivery_fee) : resolveDeliveryFee(customer.city, customer.state, storeSettings);
      if (!Number.isSafeInteger(configuredFee) || configuredFee < 0) throw new Error('Delivery fee configuration is invalid for ' + (product && product.title || 'a cart product'));
      const group = deliveryGroups.get(origin) || { origin, fee: 0, days: null, products: 0 };
      group.fee = Math.max(group.fee, configuredFee);
      if (days != null) group.days = Math.max(group.days || 0, days);
      group.products += 1;
      deliveryGroups.set(origin, group);
    });
    const freeShippingFrom = Number(storeSettings.free_shipping_from);
    const rawDeliveryFee = Array.from(deliveryGroups.values()).reduce((sum, group) => sum + group.fee, 0);
    const deliveryFee = Number.isSafeInteger(freeShippingFrom) && freeShippingFrom >= 0 && verifiedCartSubtotal >= freeShippingFrom ? 0 : rawDeliveryFee;
    const deliveryFeeBreakdown = Array.from(deliveryGroups.values()).map(function (group) {
      return { origin: group.origin, fee: deliveryFee === 0 ? 0 : group.fee, products: group.products };
    });
    const estimateParts = Array.from(deliveryGroups.values()).map(function (group) {
      if (group.origin === 'nigeria') return 'Within ' + (group.days === 3 ? '72 hours' : group.days + ' days');
      if (group.origin === 'overseas') return 'Approximately ' + group.days + ' days';
      return 'To be confirmed by ShopMore';
    });
    const deliveryEstimate = Array.from(new Set(estimateParts)).join(' · ') || 'To be confirmed by ShopMore';
    const deliveryOriginSummary = Array.from(deliveryGroups.keys()).map(function (origin) {
      return origin === 'nigeria' ? 'Local' : origin === 'overseas' ? 'International' : 'Origin to be confirmed';
    }).join(' + ');
    const orderPayload = {
      payment_method: 'flutterwave',
      payment_provider: paymentProvider,
      payment_expires_at: paymentExpiresAt,
      first_name: String(customer.firstName).slice(0, 80),
      last_name: String(customer.lastName).slice(0, 80),
      phone: String(customer.phone).slice(0, 40),
      email: String(customer.email).slice(0, 200),
      address: String(customer.address).slice(0, 500),
      city: String(customer.city).slice(0, 100),
      state: String(customer.state).slice(0, 100),
      delivery_fee: rawDeliveryFee,
      free_shipping_from: Number(storeSettings.free_shipping_from),
      delivery_estimate: deliveryEstimate,
      delivery_origin_summary: deliveryOriginSummary,
      delivery_fee_breakdown: deliveryFeeBreakdown,
      currency: 'NGN'
    };

    const createResponse = await supa('/rest/v1/rpc/create_shopmore_order', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        p_user_id: session.user.id,
        p_order: orderPayload,
        p_items: orderItems,
        p_coupon_code: couponCode || null
      })
    }, true);
    if (!createResponse.ok) {
      const detail = await createResponse.text();
      let reason = 'Could not create order (' + createResponse.status + ')';
      try { reason = JSON.parse(detail).message || JSON.parse(detail).hint || reason; } catch {}
      throw new Error(reason);
    }
    const created = await createResponse.json();
    const order = created && created.order;
    if (!order || !order.id) throw new Error('Order transaction returned an invalid response');

    const cartConversion = await supa('/rest/v1/abandoned_carts?user_id=eq.' + encodeURIComponent(session.user.id) + '&status=eq.active', {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({
        status: 'converted',
        converted_order_id: order.id,
        updated_at: new Date().toISOString()
      })
    }, true);
    if (!cartConversion.ok) console.warn('Could not mark abandoned cart as converted for order', order.id);

    // Notify only configured store administrators; push delivery is best-effort.
    try {
      const emails = adminEmails();
      if (emails.length) {
        const emailFilter = emails.map(function (email) { return '"' + email.replace(/"/g, '\\"') + '"'; }).join(',');
        const adminResponse = await supa('/rest/v1/profiles?email=in.(' + encodeURIComponent(emailFilter) + ')&select=id,email', {}, true);
        if (adminResponse.ok) {
          const admins = await adminResponse.json();
          const adminIds = admins.map(function (profile) { return profile.id; }).filter(Boolean);
          if (adminIds.length) {
            await notifyUsers(adminIds, {
              title: 'New ShopMore order',
              body: String(order.first_name || 'A customer') + ' ' + String(order.last_name || '') +
                ' placed an order · ₦' + Number(order.total || 0).toLocaleString('en-NG'),
              url: '/',
              tag: 'shopmore-new-order-' + String(order.id)
            });
          }
        } else {
          console.warn('ShopMore admin order alert recipients could not be loaded:', adminResponse.status);
        }
      }
    } catch (notificationError) {
      console.warn('Order was placed but admin push notification failed:', notificationError.message);
    }

    return json(res, 201, { order: Object.assign({}, order, {
      items: created.items || [],
      promotion_warning: created.promotion_failed === true && !couponCode
    }) });
  } catch (e) {
    return json(res, 400, { error: e.message || 'Order failed' });
  }
};
