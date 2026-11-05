const { supa } = require('./_supabase');

async function notifyUsers(userIds, payload) {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey || !Array.isArray(userIds) || !userIds.length) return { sent: 0, configured: false };

  let webpush;
  try { webpush = require('web-push'); }
  catch (error) {
    console.warn('ShopMore push notifications require the web-push package:', error.message);
    return { sent: 0, configured: false };
  }
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:support@shopmore.com', publicKey, privateKey);

  let sent = 0;
  for (let offset = 0; offset < userIds.length; offset += 100) {
    const ids = userIds.slice(offset, offset + 100);
    const filter = ids.map(id => String(id)).join(',');
    const response = await supa('/rest/v1/push_subscriptions?user_id=in.(' +
      encodeURIComponent(filter) + ')&select=id,user_id,endpoint,subscription', {}, true);
    if (!response.ok) {
      console.warn('ShopMore push subscriptions could not be loaded:', response.status);
      continue;
    }
    const subscriptions = await response.json();
    await Promise.all(subscriptions.map(async row => {
      try {
        await webpush.sendNotification(row.subscription, JSON.stringify(payload), { TTL: 60 * 60 * 24 });
        sent += 1;
      } catch (error) {
        if (error.statusCode === 404 || error.statusCode === 410) {
          await supa('/rest/v1/push_subscriptions?id=eq.' + encodeURIComponent(row.id), { method: 'DELETE' }, true);
        } else {
          console.warn('ShopMore push delivery failed:', error.statusCode || error.message);
        }
      }
    }));
  }
  return { sent, configured: true };
}

module.exports = { notifyUsers };
