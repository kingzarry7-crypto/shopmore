'use strict';

const { supa } = require('./_supabase');
const { notifyUsers } = require('./_push');

function escapeHtml(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[ch]);
}

function money(value) {
  return '₦' + Number(value || 0).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

async function sendShopMoreEmail({ to, subject, heading, intro, rows = [], actionUrl, actionLabel = 'View your order', idempotencyKey }) {
  const apiKey = String(process.env.RESEND_API_KEY || '').trim();
  const from = String(process.env.EMAIL_FROM || '').trim();
  if (!apiKey || !from || !to) return { sent: false, reason: 'email_not_configured' };

  const detailRows = rows.filter(row => row && row.label && row.value != null)
    .map(row => '<tr><td style="padding:9px 0;color:#667085;border-bottom:1px solid #edf0f2">' + escapeHtml(row.label) +
      '</td><td style="padding:9px 0;text-align:right;font-weight:700;border-bottom:1px solid #edf0f2">' + escapeHtml(row.value) + '</td></tr>').join('');
  const html = '<div style="margin:0;background:#f5f7f6;padding:28px 12px;font-family:Arial,sans-serif;color:#17211d">' +
    '<div style="max-width:620px;margin:auto;background:#fff;border:1px solid #e6ebe8;border-radius:16px;overflow:hidden">' +
    '<div style="padding:22px 26px;background:#073b36;color:#fff"><div style="font-size:25px;font-weight:800;letter-spacing:-1px">Shop<span style="color:#e5c56b">More</span></div><div style="font-size:11px;letter-spacing:2px;color:#d5e5df;margin-top:5px">ONE EASY SHOP</div></div>' +
    '<div style="padding:28px 26px"><h1 style="font-size:22px;margin:0 0 12px">' + escapeHtml(heading) + '</h1><p style="font-size:15px;line-height:1.7;color:#475467">' + escapeHtml(intro) + '</p>' +
    (detailRows ? '<table role="presentation" style="width:100%;border-collapse:collapse;margin:22px 0">' + detailRows + '</table>' : '') +
    (actionUrl ? '<p style="margin:25px 0"><a href="' + escapeHtml(actionUrl) + '" style="display:inline-block;padding:13px 20px;background:#e8c96e;color:#17211d;text-decoration:none;border-radius:8px;font-weight:700">' + escapeHtml(actionLabel) + '</a></p>' : '') +
    '<p style="font-size:13px;line-height:1.6;color:#667085">Need help? Reply to this email or contact ShopMore support. Thank you for shopping with us.</p></div>' +
    '<div style="padding:16px 26px;background:#f8faf9;color:#98a2b3;font-size:11px">ShopMore · Nigeria · This is an automatic service message about your account or order.</div></div></div>';
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json', ...(idempotencyKey ? { 'Idempotency-Key': String(idempotencyKey).slice(0, 256) } : {}) },
    body: JSON.stringify({ from, to: [to], subject, html })
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    console.warn('ShopMore transactional email was not accepted:', response.status, detail.slice(0, 240));
    return { sent: false, reason: 'provider_rejected', status: response.status };
  }
  return { sent: true };
}

async function notifyOrderPayment({ orderId, event }) {
  try {
    const response = await supa('/rest/v1/orders?id=eq.' + encodeURIComponent(orderId) +
      '&select=id,user_id,email,first_name,last_name,total,shipping,currency,tracking_code,created_at,payment_status,status,address,city,state,delivery_method,estimated_delivery', {}, true);
    if (!response.ok) throw new Error('Could not load order for email');
    const order = (await response.json())[0];
    if (!order || !order.email) return { sent: false, reason: 'order_email_missing' };

    const [itemsResponse, profileResponse] = await Promise.all([
      supa('/rest/v1/order_items?order_id=eq.' + encodeURIComponent(orderId) + '&select=title,quantity,price', {}, true),
      order.user_id ? supa('/rest/v1/profiles?id=eq.' + encodeURIComponent(order.user_id) + '&select=preferences', {}, true) : Promise.resolve(null)
    ]);
    if (!itemsResponse.ok) throw new Error('Could not load order items for email');
    if (profileResponse && profileResponse.ok) {
      const profile = (await profileResponse.json())[0];
      if (profile && profile.preferences && profile.preferences.orderUpdates === false) return { sent: false, reason: 'customer_opted_out' };
    }
    const items = await itemsResponse.json();
    const orderRef = order.tracking_code || String(order.id).slice(0, 8).toUpperCase();
    const itemRows = items.slice(0, 20).map(item => ({
      label: String(item.title || 'Product') + ' × ' + Number(item.quantity || 1),
      value: money(Number(item.price || 0) * Number(item.quantity || 1))
    }));
    itemRows.push({ label: 'Delivery fee', value: money(order.shipping) });
    itemRows.push({ label: 'Delivery method', value: order.delivery_method || 'Standard delivery' });
    itemRows.push({ label: 'Estimated delivery', value: order.estimated_delivery || 'To be confirmed' });
    itemRows.push({ label: 'Delivery address', value: [order.address, order.city, order.state].filter(Boolean).join(', ') || 'Not recorded' });
    itemRows.push({ label: 'Order total', value: money(order.total) });
    if (event === 'success') {
      return await sendShopMoreEmail({
        to: order.email,
        subject: 'Your ShopMore order ' + orderRef + ' is confirmed',
        idempotencyKey: 'shopmore-order-success-' + order.id,
        heading: 'Your order is confirmed!',
        intro: 'Hello ' + (order.first_name || 'there') + ', your payment has been verified and your ShopMore order is confirmed. We will email you again as your order is prepared and delivered.',
        rows: [{ label: 'Order number', value: orderRef }, ...itemRows, { label: 'Payment', value: 'Paid' }],
        actionUrl: 'https://shopmore.best/#/order/' + encodeURIComponent(order.id),
        actionLabel: 'View your order'
      });
    }
    if (event === 'failed') {
      return await sendShopMoreEmail({
        to: order.email,
        subject: 'An update about your ShopMore order ' + orderRef,
        idempotencyKey: 'shopmore-order-failed-' + order.id,
        heading: 'Your payment was not completed',
        intro: 'Hello ' + (order.first_name || 'there') + ', Flutterwave reported that the payment for this order was unsuccessful. Your order has not been confirmed. If your bank account was debited, please contact ShopMore support before attempting another payment.',
        rows: [{ label: 'Order number', value: orderRef }, { label: 'Order total', value: money(order.total) }, { label: 'Payment status', value: 'Failed' }],
        actionUrl: 'https://shopmore.best/#/order/' + encodeURIComponent(order.id),
        actionLabel: 'View order status'
      });
    }
    return { sent: false, reason: 'unknown_event' };
  } catch (error) {
    console.warn('ShopMore order email notification failed:', error.message);
    return { sent: false, reason: 'internal_error' };
  }
}

async function notifyOrderUpdate({ userId, adminId, orderId, title, body, eventKey }) {
  if (!userId || !orderId || !title || !body) return { inbox: false, push: 0 };

  let inbox = false;
  try {
    const saved = await supa('/rest/v1/messages', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify([{
        user_id: userId,
        title,
        body,
        category: 'order',
        created_by: adminId || null
      }])
    }, true);
    if (!saved.ok) throw new Error((await saved.text()).slice(0, 240) || 'Inbox notification failed');
    inbox = true;
  } catch (error) {
    console.warn('ShopMore order inbox notification failed:', error.message);
  }

  let push = { sent: 0, configured: false };
  try {
    push = await notifyUsers([userId], {
      title: 'ShopMore · ' + title,
      body: body.slice(0, 180),
      url: '/#/account',
      tag: 'shopmore-order-' + orderId + '-' + String(eventKey || Date.now()).replace(/[^a-z0-9_-]/gi, '-')
    });
  } catch (error) {
    console.warn('ShopMore order push notification failed:', error.message);
  }

  let email = { sent: false, reason: 'not_attempted' };
  try {
    const lookup = await supa('/rest/v1/orders?id=eq.' + encodeURIComponent(orderId) + '&select=email,user_id,tracking_code', {}, true);
    if (lookup.ok) {
      const order = (await lookup.json())[0];
      if (order && order.email) {
        const prefs = order.user_id ? await supa('/rest/v1/profiles?id=eq.' + encodeURIComponent(order.user_id) + '&select=preferences', {}, true) : null;
        let enabled = true;
        if (prefs && prefs.ok) {
          const profile = (await prefs.json())[0];
          enabled = !(profile && profile.preferences && profile.preferences.orderUpdates === false);
        }
        if (enabled) {
          email = await sendShopMoreEmail({
            to: order.email,
            subject: 'ShopMore delivery update: ' + title,
            idempotencyKey: 'shopmore-delivery-' + orderId + '-' + String(eventKey || 'update'),
            heading: title,
            intro: body,
            rows: [{ label: 'Order number', value: order.tracking_code || String(orderId).slice(0, 8).toUpperCase() }],
            actionUrl: 'https://shopmore.best/#/order/' + encodeURIComponent(order.id)
          });
        } else email = { sent: false, reason: 'customer_opted_out' };
      }
    }
  } catch (error) {
    console.warn('ShopMore delivery email failed:', error.message);
  }

  return { inbox, push: push.sent || 0, pushConfigured: !!push.configured };
}

module.exports = { notifyOrderUpdate, notifyOrderPayment, sendShopMoreEmail };
