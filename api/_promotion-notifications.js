const { supa } = require('./_supabase');
const { notifyUsers } = require('./_push');

// Save a durable inbox announcement for every marketing-opted-in customer, then send
// Web Push only to devices whose owners previously granted notification permission.
async function notifyAllCustomers({ title, body, url = '/#/shop', tag, createdBy }) {
  let notified = 0;
  let pushSent = 0;
  let pushConfigured = Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
  const pageSize = 500;

  for (let offset = 0; offset < 100000; offset += pageSize) {
    const response = await supa(
      '/rest/v1/profiles?select=id&role=eq.customer&marketing_opt_in=eq.true&order=id.asc&limit=' + pageSize + '&offset=' + offset,
      {},
      true
    );
    if (!response.ok) throw new Error('Could not load customers for the discount announcement');
    const profiles = await response.json();
    const ids = profiles.map(profile => profile.id).filter(Boolean);

    if (ids.length) {
      const rows = ids.map(user_id => ({ user_id, title, body, category: 'promotion', created_by: createdBy }));
      const saved = await supa('/rest/v1/messages', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify(rows)
      }, true);
      if (!saved.ok) throw new Error('Could not save the discount announcement to customer inboxes');
      notified += rows.length;

      try {
        const result = await notifyUsers(ids, {
          title: 'ShopMore · ' + title,
          body: String(body).slice(0, 180),
          url,
          tag: tag || 'shopmore-offer-' + Date.now()
        });
        pushSent += result.sent || 0;
        pushConfigured = pushConfigured && result.configured;
      } catch (error) {
        // Inbox delivery remains successful even if a device push provider fails.
        console.warn('ShopMore offer push delivery failed:', error.message);
      }
    }

    if (profiles.length < pageSize) break;
  }

  return { notified, pushSent, pushConfigured };
}

module.exports = { notifyAllCustomers };
