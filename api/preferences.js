const { json, requireUser, supa } = require('./_supabase');

const DEFAULT_PREFERENCES = Object.freeze({
  orderUpdates: true,
  chatMessages: true,
  activitySharing: false,
  avatarSharing: false,
  country: 'NG',
  language: 'en',
  currency: 'NGN',
  theme: 'signature'
});

function normalizedPreferences(source) {
  const preferences = { ...DEFAULT_PREFERENCES, ...(source && typeof source === 'object' ? source : {}) };
  if (!['signature','ocean','midnight','rose','forest','lavender','sunset','minimal','amoled','coffee','arctic','burgundy'].includes(preferences.theme)) preferences.theme = DEFAULT_PREFERENCES.theme;
  for (const key of ['orderUpdates', 'chatMessages', 'activitySharing', 'avatarSharing']) {
    if (typeof preferences[key] !== 'boolean') preferences[key] = DEFAULT_PREFERENCES[key];
  }
  return preferences;
}

function preferenceResponse(source, marketingOptIn) {
  const preferences = normalizedPreferences(source);
  // Keep the nested contract used by the storefront and expose the fields
  // at the top level for clients that consume the customer preferences object directly.
  return { ...preferences, preferences, marketingOptIn: Boolean(marketingOptIn) };
}

module.exports = async function handler(req, res) {
  const session = await requireUser(req, res);
  if (!session) return;

  if (req.method === 'GET') {
    return json(res, 200, preferenceResponse(session.profile?.preferences, session.profile?.marketing_opt_in));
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
      if (Object.keys(supplied).some(key => !['orderUpdates', 'chatMessages', 'activitySharing', 'avatarSharing', 'theme'].includes(key))) {
        return json(res, 400, { error: 'One or more preferences cannot be changed' });
      }
      const preferenceKeys = ['orderUpdates', 'chatMessages', 'activitySharing', 'avatarSharing'];
      if (supplied.theme !== undefined && !['signature','ocean','midnight','rose','forest','lavender','sunset','minimal','amoled','coffee','arctic','burgundy'].includes(supplied.theme)) return json(res, 400, { error: 'Choose a supported ShopMore theme' });
      for (const key of preferenceKeys) {
        if (supplied[key] !== undefined && typeof supplied[key] !== 'boolean') {
          return json(res, 400, { error: key + ' must be true or false' });
        }
      }
      const changed = preferenceKeys.filter(key => supplied[key] !== undefined);
      if (supplied.theme !== undefined) changed.push('theme');
      if (changed.length) {
        updates.preferences = normalizedPreferences(session.profile?.preferences);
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
      ...preferenceResponse(saved.preferences || updates.preferences || session.profile?.preferences, saved.marketing_opt_in === undefined ? (updates.marketing_opt_in === undefined ? session.profile?.marketing_opt_in : updates.marketing_opt_in) : saved.marketing_opt_in)
    });
  } catch (error) {
    return json(res, 400, { error: error.message || 'Could not save account preferences' });
  }
};
