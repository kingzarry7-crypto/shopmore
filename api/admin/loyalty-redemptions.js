'use strict';
const { json, requireAdmin, supa } = require('../_supabase');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

module.exports = async function handler(req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  try {
    if (req.method === 'GET') {
      const status = String(req.query?.status || '').trim();
      const allowed = ['pending', 'processing', 'shipped', 'delivered', 'cancelled'];
      let query = '/rest/v1/shopmore_loyalty_redemptions?select=*,profiles(full_name,email,phone)&order=created_at.asc&limit=200';
      if (status && allowed.includes(status)) query += '&status=eq.' + encodeURIComponent(status);
      const response = await supa(query, {}, true);
      if (!response.ok) throw new Error('Could not load Points Mall redemptions');
      return json(res, 200, { redemptions: await response.json() });
    }

    if (req.method === 'PATCH') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
      const id = String(body.id || '').trim();
      const status = String(body.status || '').trim();
      const trackingCode = String(body.trackingCode || '').trim().slice(0, 100);
      if (!UUID_RE.test(id) || !['processing', 'shipped', 'delivered', 'cancelled'].includes(status)) {
        return json(res, 400, { error: 'Choose a valid reward and status' });
      }
      if (status === 'shipped' && !trackingCode) {
        return json(res, 400, { error: 'Enter the tracking code before marking this reward as shipped' });
      }
      const beforeResponse = await supa(
        '/rest/v1/shopmore_loyalty_redemptions?id=eq.' + encodeURIComponent(id) + '&select=id,user_id,status,product_title',
        {},
        true
      );
      if (!beforeResponse.ok) throw new Error('Could not verify the reward order before updating it');
      const beforeRows = await beforeResponse.json();
      if (!beforeRows.length) return json(res, 404, { error: 'Reward order not found' });
      const before = beforeRows[0];

      const response = await supa('/rest/v1/rpc/update_shopmore_redemption_status', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          p_redemption_id: id,
          p_status: status,
          p_tracking_code: trackingCode || null
        })
      }, true);
      if (!response.ok) {
        const detail = await response.text().catch(() => '');
        let message = 'Could not update the reward status';
        try { message = JSON.parse(detail).message || message; } catch {}
        return json(res, 409, { error: message });
      }
      const redemption = await response.json();
      if (before.status !== status && before.user_id) {
      const statusLabels = {
        processing: 'is being prepared',
        shipped: 'has been shipped',
        delivered: 'has been delivered',
        cancelled: 'was cancelled and your points have been returned'
      };
      const messageBody = 'Your Points Mall reward "' + String(redemption.product_title || 'reward').slice(0, 120) +
        '" ' + (statusLabels[status] || 'has been updated') +
        (status === 'shipped' && trackingCode ? '. Tracking code: ' + trackingCode : '.') +
        ' View your ShopMore rewards to follow its progress.';
      const notice = await supa('/rest/v1/messages', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({
          user_id: redemption.user_id,
          title: 'Points Mall reward update',
          body: messageBody,
          category: 'order'
        })
      }, true);
      if (!notice.ok) console.warn('ShopMore reward status message could not be saved:', (await notice.text()).slice(0, 160));
      }
      return json(res, 200, { redemption });
    }

    return json(res, 405, { error: 'Method not allowed' });
  } catch (error) {
    return json(res, 400, { error: error.message || 'Points Mall operation failed' });
  }
};
