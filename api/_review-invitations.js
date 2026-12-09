'use strict';

const { supa } = require('./_supabase');
const { sendShopMoreEmail } = require('./_order-notifications');

async function requestProductReviewsForOrder(orderId) {
  const orderResponse = await supa('/rest/v1/orders?id=eq.' + encodeURIComponent(orderId) +
    '&select=id,user_id,email,first_name,status,delivery_status,payment_status', {}, true);
  if (!orderResponse.ok) throw new Error('Could not load delivered order for review invitations');
  const order = (await orderResponse.json())[0];
  if (!order || order.delivery_status !== 'delivered' && order.status !== 'delivered' || order.payment_status !== 'paid' || !order.user_id || !order.email) {
    return { sent: false, reason: 'order_not_eligible' };
  }

  const itemsResponse = await supa('/rest/v1/order_items?order_id=eq.' + encodeURIComponent(order.id) +
    '&select=product_id,title,quantity', {}, true);
  if (!itemsResponse.ok) throw new Error('Could not load delivered order items');
  const items = await itemsResponse.json();
  const uniqueItems = Array.from(new Map(items.filter(item => item.product_id)
    .map(item => [String(item.product_id), item])).values());
  if (!uniqueItems.length) return { sent: false, reason: 'no_products' };

  const failedRetry = await supa('/rest/v1/product_review_requests?order_id=eq.' +
    encodeURIComponent(order.id) + '&user_id=eq.' + encodeURIComponent(order.user_id) +
    '&status=eq.failed', {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ status: 'pending', last_error: null })
    }, true);
  if (!failedRetry.ok) throw new Error('Could not retry failed review invitations');
  const pendingResponse = await supa('/rest/v1/product_review_requests?order_id=eq.' +
    encodeURIComponent(order.id) + '&user_id=eq.' + encodeURIComponent(order.user_id) +
    '&status=eq.pending&select=id,product_id', {}, true);
  if (!pendingResponse.ok) throw new Error('Could not load pending review invitations');
  let pending = await pendingResponse.json();
  const existingResponse = await supa('/rest/v1/product_review_requests?order_id=eq.' +
    encodeURIComponent(order.id) + '&user_id=eq.' + encodeURIComponent(order.user_id) +
    '&select=product_id,status', {}, true);
  if (!existingResponse.ok) throw new Error('Could not check previous review invitations');
  const existing = await existingResponse.json();
  const known = new Set(existing.map(row => String(row.product_id)));
  const missing = uniqueItems.filter(item => !known.has(String(item.product_id)));
  if (missing.length) {
    const insert = await supa('/rest/v1/product_review_requests?on_conflict=order_id,product_id,user_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
      body: JSON.stringify(missing.map(item => ({
        order_id: order.id, product_id: String(item.product_id), user_id: order.user_id, status: 'pending'
      })))
    }, true);
    if (!insert.ok) throw new Error('Could not record review invitations');
    const refresh = await supa('/rest/v1/product_review_requests?order_id=eq.' +
      encodeURIComponent(order.id) + '&user_id=eq.' + encodeURIComponent(order.user_id) +
      '&status=eq.pending&select=id,product_id', {}, true);
    if (!refresh.ok) throw new Error('Could not refresh pending review invitations');
    pending = await refresh.json();
  }
  if (!pending.length) return { sent: false, reason: 'already_invited' };

  const profileResponse = await supa('/rest/v1/profiles?id=eq.' + encodeURIComponent(order.user_id) + '&select=preferences', {}, true);
  if (profileResponse.ok) {
    const profile = (await profileResponse.json())[0];
    if (profile && profile.preferences && profile.preferences.orderUpdates === false) {
      const pendingIds = pending.map(row => '"' + String(row.id).replace(/"/g, '') + '"').join(',');
      if (pendingIds) await supa('/rest/v1/product_review_requests?id=in.(' + encodeURIComponent(pendingIds) + ')', {
        method: 'PATCH', headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ status: 'skipped', last_error: 'Customer opted out of order updates' })
      }, true);
      return { sent: false, reason: 'customer_opted_out' };
    }
  }
  const itemById = new Map(uniqueItems.map(item => [String(item.product_id), item]));
  const pendingItems = pending.map(row => itemById.get(String(row.product_id))).filter(Boolean);
  const result = await sendShopMoreEmail({
    to: order.email,
    subject: 'How was your ShopMore order?',
    idempotencyKey: ('shopmore-review-request-' + order.id + '-' + pending.length + '-' + pending.map(row => row.product_id).sort().join('')).slice(0, 240),
    heading: 'Thank you for shopping with ShopMore!',
    intro: 'Hello ' + (order.first_name || 'there') + ', we hope your delivered order arrived safely. When you have a moment, please visit the product pages below and share an honest rating and review. Your feedback helps other shoppers make informed decisions.',
    rows: pendingItems.map(item => ({
      label: String(item.title || 'ShopMore product').slice(0, 100),
      value: 'Quantity: ' + Number(item.quantity || 1)
    })),
    actionUrl: 'https://shopmore.best/#/order/' + encodeURIComponent(order.id),
    actionLabel: 'View my delivered order'
  });
  const ids = pending.map(row => row.id);
  const idFilter = ids.map(id => '"' + String(id).replace(/"/g, '') + '"').join(',');
  const update = await supa('/rest/v1/product_review_requests?id=in.(' + encodeURIComponent(idFilter) + ')', {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify(result.sent
      ? { status: 'sent', sent_at: new Date().toISOString(), last_error: null }
      : { status: 'failed', last_error: String(result.reason || 'email_not_sent').slice(0, 200) })
  }, true);
  if (!update.ok) throw new Error('Review invitation email status could not be saved');
  return { sent: result.sent === true, products: pending.length, reason: result.reason || null };
}

module.exports = { requestProductReviewsForOrder };
