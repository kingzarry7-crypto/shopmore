const { supa } = require('./_supabase');
const { notifyUsers } = require('./_push');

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

  return { inbox, push: push.sent || 0, pushConfigured: !!push.configured };
}

module.exports = { notifyOrderUpdate };
