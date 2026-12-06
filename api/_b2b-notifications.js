'use strict';

const { supa } = require('./_supabase');
const { notifyUsers } = require('./_push');

async function notifyB2bOrderParticipant(orderId, recipientRole, notice) {
  const id = String(orderId || '').trim();
  if (!id || !['buyer', 'supplier'].includes(recipientRole) || !notice) {
    return { sent: 0, configured: false };
  }

  try {
    const response = await supa(
      '/rest/v1/supplier_b2b_orders?select=buyer_user_id,supplier_id&id=eq.' +
        encodeURIComponent(id) + '&limit=1',
      {},
      true
    );
    if (!response.ok) return { sent: 0, configured: false };
    const rows = await response.json();
    const order = rows[0];
    if (!order) return { sent: 0, configured: false };

    const recipientId = recipientRole === 'buyer' ? order.buyer_user_id : order.supplier_id;
    if (!recipientId) return { sent: 0, configured: false };

    const tagSuffix = String(notice.tag || 'updated').replace(/[^a-z0-9_-]/gi, '').slice(0, 36) || 'updated';
    return await notifyUsers([recipientId], {
      title: String(notice.title || 'ShopMore wholesale order update').slice(0, 80),
      body: String(notice.body || 'Your wholesale order has an update.').slice(0, 180),
      tag: 'shopmore-b2b-' + id + '-' + tagSuffix,
      url: recipientRole === 'supplier' ? '/supplier-orders.html' : '/wholesale.html#orders'
    });
  } catch (error) {
    console.warn('ShopMore B2B order push notification failed:', error.message);
    return { sent: 0, configured: false };
  }
}

module.exports = { notifyB2bOrderParticipant };
