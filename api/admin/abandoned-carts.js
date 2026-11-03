const { json, requireAdmin, supa } = require('../_supabase');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{12}$/i;

module.exports = async function (req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed' });

  try {
    const query = req.query || {};
    const offset = Number(query.offset || 0);
    const limit = Number(query.limit || 25);
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1000000 ||
        !Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
      throw new Error('Invalid abandoned-cart pagination');
    }

    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const response = await supa(
      '/rest/v1/abandoned_carts?select=id,user_id,items,subtotal,currency,status,checkout_started_at,last_seen_at&status=eq.active&last_seen_at=lt.' +
        encodeURIComponent(cutoff) + '&order=last_seen_at.desc',
      { headers: { Range: offset + '-' + (offset + limit - 1), Prefer: 'count=exact' } },
      true
    );
    if (!response.ok) throw new Error('Could not load abandoned carts');
    const carts = await response.json();
    const ids = carts.map(cart => cart.user_id).filter(id => UUID.test(String(id)));
    const profiles = new Map();
    if (ids.length) {
      const profileResponse = await supa(
        '/rest/v1/profiles?id=in.(' + ids.join(',') + ')&role=eq.customer&select=id,full_name,email,phone,marketing_opt_in',
        {},
        true
      );
      if (!profileResponse.ok) throw new Error('Could not load customer contact preferences');
      for (const profile of await profileResponse.json()) profiles.set(profile.id, profile);
    }

    const enriched = carts.map(cart => {
      const profile = profiles.get(cart.user_id) || {};
      return {
        id: cart.id,
        user_id: cart.user_id,
        items: cart.items,
        subtotal: cart.subtotal,
        currency: cart.currency,
        checkout_started_at: cart.checkout_started_at,
        last_seen_at: cart.last_seen_at,
        customer: {
          full_name: profile.full_name || '',
          email: profile.email || '',
          phone: profile.phone || '',
          marketing_opt_in: profile.marketing_opt_in === true
        }
      };
    });
    const contentRange = response.headers?.get?.('content-range') || '';
    const countPart = contentRange.substring(contentRange.lastIndexOf('/') + 1);
    const total = countPart && countPart !== '*' ? Number(countPart) : offset + carts.length;
    return json(res, 200, {
      carts: enriched,
      offset,
      limit,
      total,
      hasMore: offset + carts.length < total,
      recoveryPolicy: 'Only contact customers through marketing channels when their recorded marketing consent is true. No recovery messages are sent automatically.'
    });
  } catch (error) {
    return json(res, 400, { error: error.message || 'Abandoned-cart lookup failed' });
  }
};
