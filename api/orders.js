const { json, requireUser, supa, adminEmails } = require('./_supabase');
const { notifyUsers } = require('./_push');
const { cleanupExpiredOrders } = require('./_cleanup');
const { loadStoreSettings, isDeliveryAreaSupported, isPaymentMethodConfigured, resolveDeliveryFee } = require('./_store-settings');

module.exports = async function (req, res) {
  const session = await requireUser(req, res);
  if (!session) return;

  try {
    await cleanupExpiredOrders().catch(function () {});

    if (req.method === 'PATCH') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      const id = String(body.id || '');
      const reference = String(body.paymentReference || '').trim().slice(0, 120);
      if (!id || !/^[A-Za-z0-9._/-]{4,120}$/.test(reference)) return json(res, 400, { error: 'Enter a valid transfer reference' });
      const lookup = await supa('/rest/v1/orders?id=eq.' + encodeURIComponent(id) + '&user_id=eq.' + encodeURIComponent(session.user.id) + '&select=id,status,payment_status,payment_expires_at', {}, true);
      if (!lookup.ok) throw new Error('Could not load order');
      const found = (await lookup.json())[0];
      if (!found) return json(res, 404, { error: 'Order not found' });
      if (found.payment_status !== 'pending' || found.status !== 'pending') return json(res, 409, { error: 'This order is no longer awaiting payment' });
      if (!found.payment_expires_at || Date.parse(found.payment_expires_at) <= Date.now()) { await cleanupExpiredOrders().catch(function () {}); return json(res, 409, { error: 'The 20-minute payment window has expired. Please place a new order.' }); }
      const update = await supa('/rest/v1/orders?id=eq.' + encodeURIComponent(id) + '&user_id=eq.' + encodeURIComponent(session.user.id) + '&status=eq.pending&payment_status=eq.pending&payment_expires_at=gt.' + encodeURIComponent(new Date().toISOString()), { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ payment_reference: reference, payment_submitted_at: new Date().toISOString() }) }, true);
      if (!update.ok) throw new Error('Could not submit payment reference');
      const updatedRows = await update.json();
      if (!updatedRows.length) return json(res, 409, { error: 'This order is no longer awaiting payment' });
      return json(res, 200, { order: updatedRows[0], message: 'Payment submitted for admin verification' });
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
    const paymentMethod = String(body.paymentMethod || 'opay').toLowerCase();
    const paymentProvider = String(body.paymentProvider || 'opay').toLowerCase();
    if (!['opay', 'palmpay', 'flutterwave'].includes(paymentProvider)) throw new Error('Unsupported payment provider');
    if (paymentProvider === 'flutterwave') {
      if (paymentMethod !== 'flutterwave') throw new Error('Invalid card payment selection');
    } else if (paymentMethod !== 'opay' || !isPaymentMethodConfigured(storeSettings, paymentProvider)) {
      const providerName = paymentProvider === 'palmpay' ? 'PalmPay' : 'OPay';
      throw new Error(providerName + ' transfer is not configured. Please contact Shop More support.');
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

    // Only identifiers and requested quantities/options cross this boundary.
    // The database transaction reloads and locks catalog rows, recalculates
    // prices, creates the order/items, applies discounts, and reserves stock.
    const orderItems = items.map(function (item) {
      return {
        product_id: String(item.id || '').trim(),
        variant_id: String(item.variantId || '').trim() || null,
        quantity: Number(item.qty),
        size: String(item.size || '').slice(0, 40),
        color: String(item.color || '').slice(0, 40)
      };
    });

    const paymentExpiresAt = new Date(Date.now() + 20 * 60 * 1000).toISOString();
    const deliveryFee = resolveDeliveryFee(customer.city, customer.state, storeSettings);
    const orderPayload = {
      payment_method: paymentProvider === 'flutterwave' ? 'flutterwave' : 'opay',
      payment_provider: paymentProvider,
      payment_expires_at: paymentExpiresAt,
      first_name: String(customer.firstName).slice(0, 80),
      last_name: String(customer.lastName).slice(0, 80),
      phone: String(customer.phone).slice(0, 40),
      email: String(customer.email).slice(0, 200),
      address: String(customer.address).slice(0, 500),
      city: String(customer.city).slice(0, 100),
      state: String(customer.state).slice(0, 100),
      delivery_fee: deliveryFee,
      free_shipping_from: Number(storeSettings.free_shipping_from),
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
      const emails = (function () {
        if (typeof adminEmails === 'function') return adminEmails();
        return String(process.env.ADMIN_EMAILS || '').split(',').map(function (email) { return email.trim().toLowerCase(); }).filter(Boolean);
      })();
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

    return json(res, 201, { order: Object.assign({}, order, { items: created.items || [] }) });
  } catch (e) {
    return json(res, 400, { error: e.message || 'Order failed' });
  }
};
