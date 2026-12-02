const { json, requireUser, supa, adminEmails } = require('./_supabase');
const { notifyUsers } = require('./_push');
const { cleanupExpiredOrders } = require('./_cleanup');
const { loadStoreSettings, isDeliveryAreaSupported, isPaymentMethodConfigured, resolveDeliveryFee } = require('./_store-settings');

async function getProducts(ids) {
  const cleaned = ids.map(function (x) {
    return String(x).replace(/"/g, '');
  });
  const q = cleaned.map(function (x) {
    return '"' + x + '"';
  }).join(',');
  const r = await supa(
    '/rest/v1/products?id=in.(' + encodeURIComponent(q) + ')&active=eq.true&seller_id=is.null&select=id,title,category,price,stock,seller_id',
    {},
    true
  );
  if (!r.ok) throw new Error('Could not load products');
  return await r.json();
}

async function deleteOrder(id) {
  await supa('/rest/v1/orders?id=eq.' + encodeURIComponent(id), { method: 'DELETE' }, true);
}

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

    if (req.method !== 'POST') {
      return json(res, 405, { error: 'Method not allowed' });
    }

    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const items = Array.isArray(body.items) ? body.items : [];
    if (!items.length || items.length > 50) {
      return json(res, 400, { error: 'Cart is empty' });
    }

    const products = await getProducts(
      items.map(function (x) {
        return x.id;
      }).filter(function (v, i, a) {
        return a.indexOf(v) === i;
      })
    );
    const map = new Map(
      products.map(function (p) {
        return [p.id, p];
      })
    );
    const productVariantFilter=products.map(function(product){return '"'+String(product.id).replace(/"/g,'')+'"'}).join(',');
    let variantMap=new Map(),variantsByProduct=new Map();
    if(productVariantFilter){
      const variantsResponse=await supa('/rest/v1/product_variants?select=id,product_id,sku,attributes,price,stock,active&product_id=in.('+encodeURIComponent(productVariantFilter)+')',{},true);
      if(!variantsResponse.ok)throw new Error('Could not verify the selected product options');
      const allVariants=await variantsResponse.json();
      allVariants.forEach(function(variant){
        variantMap.set(String(variant.id),variant);
        const list=variantsByProduct.get(String(variant.product_id))||[];
        list.push(variant);variantsByProduct.set(String(variant.product_id),list);
      });
    }

    const sellerIds = Array.from(new Set(products.map(function (p) { return p.seller_id; }).filter(Boolean)));
    if (sellerIds.length) {
      const sellerQuery = sellerIds.map(function (id) { return '"' + String(id).replace(/"/g, '') + '"'; }).join(',');
      const sellerResponse = await supa('/rest/v1/seller_accounts?user_id=in.(' + encodeURIComponent(sellerQuery) + ')&select=user_id,seller_status,subscription_status,current_period_end', {}, true);
      if (!sellerResponse.ok) throw new Error('Could not verify seller availability');
      const sellerMap = new Map((await sellerResponse.json()).map(function (seller) { return [seller.user_id, seller]; }));
      sellerIds.forEach(function (sellerId) {
        const seller = sellerMap.get(sellerId);
        if (!seller || seller.seller_status !== 'active' || seller.subscription_status !== 'active' || !seller.current_period_end || Date.parse(seller.current_period_end) <= Date.now()) {
          throw new Error('A seller product is temporarily unavailable. Please remove it from your cart and refresh the store.');
        }
      });
    }

    const lines = items.map(function (i) {
      const p = map.get(i.id);
      const qty = Number(i.qty);
      if (!p || !Number.isInteger(qty) || qty < 1 || qty > 20) {
        throw new Error('Invalid cart item');
      }
      const variantId=String(i.variantId||'').trim();
      const variant=variantId?variantMap.get(variantId):null;
      if(variantId&&(!variant||String(variant.product_id)!==String(p.id)||variant.active===false))throw new Error('The selected product option is no longer available. Please refresh the product page.');
      if(!variantId&&(variantsByProduct.get(String(p.id))||[]).length)throw new Error('Choose an available option for '+p.title);
      if(variant){
        if(qty>Number(variant.stock||0))throw new Error(p.title+' has only '+Number(variant.stock||0)+' of that option left');
      }else if(Number.isFinite(Number(p.stock))&&qty>Number(p.stock)){
        throw new Error(p.title+' has only '+p.stock+' left in stock');
      }
      const attributes=variant&&variant.attributes&&typeof variant.attributes==='object'?variant.attributes:{};
      const variantLabel=Object.keys(attributes).map(function(key){return key+': '+String(attributes[key])}).join(' · ');
      return {
        product_id: p.id,
        variant_id: variant?variant.id:null,
        variant_label: variantLabel,
        seller_id: p.seller_id || null,
        title: p.title,
        category: String(p.category||''),
        price: Number(variant?variant.price:p.price),
        quantity: qty,
        size: String(i.size || attributes.Size || attributes.size || '').slice(0, 40),
        color: String(i.color || attributes.Colour || attributes.Color || attributes.colour || '').slice(0, 40)
      };
    });

    const subtotal = lines.reduce(function (s, x) {
      return s + x.price * x.quantity;
    }, 0);
    const storeSettings = await loadStoreSettings(supa);
    const paymentMethod = String(body.paymentMethod || 'opay').toLowerCase();
    const paymentProvider = String(body.paymentProvider || 'opay').toLowerCase();
    if (!['opay','palmpay','flutterwave'].includes(paymentProvider)) throw new Error('Unsupported payment provider');
    if (paymentProvider === 'flutterwave') { if (paymentMethod !== 'flutterwave') throw new Error('Invalid card payment selection'); }
    else if (paymentMethod !== 'opay' || !isPaymentMethodConfigured(storeSettings, paymentProvider)) {
      const providerName = paymentProvider === 'palmpay' ? 'PalmPay' : 'OPay';
      throw new Error(providerName + ' transfer is not configured. Please contact Shop More support.');
    }
    const customer = body.customer || {};
    const shipping = subtotal >= Number(storeSettings.free_shipping_from) ? 0 : resolveDeliveryFee(customer.city, customer.state, storeSettings);
    const total = subtotal + shipping;
    const couponCode = String(body.couponCode || '').trim().toUpperCase();
    if (couponCode && !/^[A-Z0-9_-]{3,32}$/.test(couponCode)) throw new Error('Enter a valid coupon code');
    const c = customer;

    const required = ['firstName', 'lastName', 'phone', 'email', 'address', 'city', 'state'];
    for (var ki = 0; ki < required.length; ki++) {
      var k = required[ki];
      if (!String(c[k] || '').trim()) {
        throw new Error('Missing customer field: ' + k);
      }
    }

    if (!isDeliveryAreaSupported(c.city, c.state, storeSettings.delivery_areas)) {
      throw new Error('Sorry, we do not deliver to this city and state yet. Please contact support for assistance.');
    }

    const paymentExpiresAt = new Date(Date.now() + 20 * 60 * 1000).toISOString();
    const payload = {
      user_id: session.user.id,
      status: 'pending',
      payment_method: paymentProvider === 'flutterwave' ? 'flutterwave' : 'opay',
      payment_status: 'pending',
      payment_provider: paymentProvider,
      payment_expires_at: paymentExpiresAt,
      first_name: String(c.firstName).slice(0, 80),
      last_name: String(c.lastName).slice(0, 80),
      phone: String(c.phone).slice(0, 40),
      email: String(c.email).slice(0, 200),
      address: String(c.address).slice(0, 500),
      city: String(c.city).slice(0, 100),
      state: String(c.state).slice(0, 100),
      subtotal: subtotal,
      shipping: shipping,
      total: total,
      currency: 'NGN'
    };

    const or = await supa(
      '/rest/v1/orders',
      {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(payload)
      },
      true
    );
    if (!or.ok) throw new Error('Could not create order (' + or.status + ')');
    const orderRows = await or.json();
    const order = orderRows[0];

    if (couponCode) {
      const discountResponse = await supa('/rest/v1/rpc/apply_discount_code', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          p_order_id: order.id,
          p_user_id: session.user.id,
          p_code: couponCode,
          p_subtotal: subtotal,
          p_currency: 'NGN'
        })
      }, true);
      if (!discountResponse.ok) {
        await deleteOrder(order.id);
        const detail = await discountResponse.text();
        let reason = 'Coupon could not be applied';
        try { reason = JSON.parse(detail).message || reason; } catch {}
        throw new Error(reason);
      }
      const discount = await discountResponse.json();
      order.coupon_code = discount.coupon_code;
      order.discount_amount = Number(discount.discount_amount || 0);
      order.total = Number(discount.total);
    } else {
      // Automatic promotions are optional. A promotion lookup/calculation failure
      // must never prevent a customer from placing a normal, undiscounted order.
      try {
        const promotionResponse = await supa('/rest/v1/rpc/apply_automatic_promotion', {
          method: 'POST',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify({
            p_order_id: order.id,
            p_user_id: session.user.id,
            p_subtotal: subtotal,
            p_cart_items: lines.map(function (line) {
              return { product_id: line.product_id, category: line.category, line_total: line.price * line.quantity };
            })
          })
        }, true);
        if (!promotionResponse.ok) {
          const detail = await promotionResponse.text();
          console.warn('Automatic promotion skipped; continuing checkout:', detail.slice(0, 300));
        } else {
          const promotion = await promotionResponse.json();
          if (promotion && promotion.promotion_applied) {
            order.promotion_id = promotion.promotion_id;
            order.promotion_name = promotion.promotion_name;
            order.promotion_discount_amount = Number(promotion.discount_amount || 0);
            order.total = Number(promotion.total);
          }
        }
      } catch (promotionError) {
        console.warn('Automatic promotion skipped; continuing checkout:', promotionError.message);
      }
    }

    const ir = await supa(
      '/rest/v1/order_items',
      {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify(
          lines.map(function (x) {
            return { product_id: x.product_id, variant_id: x.variant_id, variant_label: x.variant_label, seller_id: x.seller_id, title: x.title, price: x.price, quantity: x.quantity, size: x.size, color: x.color, order_id: order.id };
          })
        )
      },
      true
    );
    if (!ir.ok) {
      await deleteOrder(order.id);
      throw new Error('Could not create order items (' + ir.status + ')');
    }

    const reserve = await supa(
      '/rest/v1/rpc/reserve_order_stock',
      {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ p_order_id: order.id })
      },
      true
    );
    if (!reserve.ok) {
      await deleteOrder(order.id);
      const msg = (await reserve.text()).slice(0, 300);
      throw new Error(msg || 'Product stock changed; please refresh your cart');
    }

    order.stock_reserved = true;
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

    // Notify only the configured store administrators; push delivery is best-effort
    // and must never turn a successfully placed customer order into a checkout error.
    try {
      const emails = (function () {
        if (typeof adminEmails === 'function') {
          const emails = adminEmails();
          return emails;
        }
        return String(process.env.ADMIN_EMAILS || '').split(',').map(function (email) { return email.trim().toLowerCase(); }).filter(Boolean);
      })();
      if (emails.length) {
        const emailFilter = emails.map(function (email) {
          return '"' + email.replace(/"/g, '\\"') + '"';
        }).join(',');
        const adminResponse = await supa('/rest/v1/profiles?email=in.(' +
          encodeURIComponent(emailFilter) + ')&select=id,email', {}, true);
        if (adminResponse.ok) {
          const admins = await adminResponse.json();
          const adminIds = admins.map(function (profile) { return profile.id; }).filter(Boolean);
          if (adminIds.length) {
            await notifyUsers(adminIds, {
              title: 'New ShopMore order',
              body: String(order.first_name || 'A customer') + ' ' +
                String(order.last_name || '') + ' placed an order · ₦' +
                Number(order.total || 0).toLocaleString('en-NG'),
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
    return json(res, 201, { order: Object.assign({}, order, { items: lines }) });
  } catch (e) {
    return json(res, 400, { error: e.message || 'Order failed' });
  }
};
