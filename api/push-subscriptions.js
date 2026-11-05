const { json, requireUser, supa } = require('./_supabase');

module.exports = async function handler(req, res) {
  const session = await requireUser(req, res);
  if (!session) return;
  const userId = session.user.id;

  if (req.method === 'GET') {
    return json(res, 200, {
      publicKey: process.env.VAPID_PUBLIC_KEY || '',
      configured: Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY)
    });
  }

  if (req.method === 'POST') {
    try {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      const subscription = body.subscription;
      if (!subscription || typeof subscription.endpoint !== 'string' ||
          !subscription.endpoint.startsWith('https://') ||
          !subscription.keys || !subscription.keys.p256dh || !subscription.keys.auth) {
        return json(res, 400, { error: 'A valid browser push subscription is required' });
      }
      const row = { user_id: userId, endpoint: subscription.endpoint, subscription };
      const saved = await supa('/rest/v1/push_subscriptions?on_conflict=endpoint', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(row)
      }, true);
      if (!saved.ok) throw new Error('Could not save notification settings');
      return json(res, 200, { ok: true });
    } catch (error) {
      return json(res, 400, { error: error.message || 'Could not enable notifications' });
    }
  }

  if (req.method === 'DELETE') {
    const endpoint = String((req.query && req.query.endpoint) || '');
    if (!endpoint.startsWith('https://')) return json(res, 400, { error: 'Subscription endpoint required' });
    const removed = await supa('/rest/v1/push_subscriptions?user_id=eq.' +
      encodeURIComponent(userId) + '&endpoint=eq.' + encodeURIComponent(endpoint), { method: 'DELETE' }, true);
    if (!removed.ok) return json(res, 400, { error: 'Could not remove notification settings' });
    return json(res, 200, { ok: true });
  }

  return json(res, 405, { error: 'Method not allowed' });
};
