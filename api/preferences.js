const { json, requireUser, supa } = require('./_supabase');

const DEFAULT_PREFERENCES = Object.freeze({
  orderUpdates: true,
  chatMessages: true,
  activitySharing: false,
  avatarSharing: false,
  country: 'NG',
  language: 'en',
  currency: 'NGN'
});

module.exports = async function handler(req, res) {
  const session = await requireUser(req, res);
  if (!session) return;

  if (req.method === 'GET') {
    return json(res, 200, {
      preferences: { ...DEFAULT_PREFERENCES, ...(session.profile?.preferences || {}) },
      marketingOptIn: Boolean(session.profile?.marketing_opt_in)
    });
  }
  if (req.method !== 'PATCH') return json(res, 405, { error: 'Method not allowed' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const updates = {};
    if (body.preferences !== undefined) {
      if (!body.preferences || typeof body.preferences !== 'object' || Array.isArray(body.preferences)) {
        return json(res, 400, { error: 'Preferences must be an object' });
      }
      const supplied = body.preferences;
      if (Object.keys(supplied).some(key => !['orderUpdates', 'chatMessages', 'activitySharing', 'avatarSharing'].includes(key))) {
        return json(res, 400, { error: 'One or more preferences cannot be changed' });
      }
      const preferenceKeys = ['orderUpdates', 'chatMessages', 'activitySharing', 'avatarSharing'];
      for (const key of preferenceKeys) {
        if (supplied[key] !== undefined && typeof supplied[key] !== 'boolean') {
          return json(res, 400, { error: key + ' must be true or false' });
        }
      }
      const changed = preferenceKeys.filter(key => supplied[key] !== undefined);
      if (changed.length) {
        updates.preferences = { ...DEFAULT_PREFERENCES, ...(session.profile?.preferences || {}) };
        for (const key of changed) updates.preferences[key] = supplied[key];
      }
    }
    if (body.marketing_opt_in !== undefined) {
      if (typeof body.marketing_opt_in !== 'boolean') return json(res, 400, { error: 'Marketing preference must be true or false' });
      updates.marketing_opt_in = body.marketing_opt_in;
    }
    if (!Object.keys(updates).length) return json(res, 400, { error: 'No supported preference supplied' });

    const response = await supa('/rest/v1/profiles?id=eq.' + encodeURIComponent(session.user.id), {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(updates)
    }, true);
    if (!response.ok) {
      const detail = await response.text();
      throw new Error('Could not save account preferences: ' + detail.slice(0, 180));
    }
    const rows = await response.json();
    const saved = rows[0] || {};
    return json(res, 200, {
      preferences: { ...DEFAULT_PREFERENCES, ...(saved.preferences || updates.preferences || {}) },
      marketingOptIn: saved.marketing_opt_in === undefined ? Boolean(updates.marketing_opt_in) : Boolean(saved.marketing_opt_in)
    });
  } catch (error) {
    return json(res, 400, { error: error.message || 'Could not save account preferences' });
  }
};
