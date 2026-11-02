const { json, requireUser, supa } = require('./_supabase');

function adminEmails() {
  return String(process.env.ADMIN_EMAILS || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
}

async function patchProfileRole(userId, role) {
  const r = await supa('/rest/v1/profiles?id=eq.' + encodeURIComponent(userId), {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ role })
  }, true);
  if (!r.ok) throw new Error('Could not synchronize administrator profile role');
}

async function syncAdminAllowlist(session, allowedEmails, configuredAdmin) {
  const rowsResponse = await supa('/rest/v1/admin_allowlist?select=user_id,email', {}, true);
  if (!rowsResponse.ok) throw new Error('Administrator allowlist migration is not installed');
  const rows = await rowsResponse.json();

  for (const row of rows) {
    const rowEmail = String(row.email || '').trim().toLowerCase();
    if (!allowedEmails.includes(rowEmail)) {
      const removed = await supa('/rest/v1/admin_allowlist?user_id=eq.' + encodeURIComponent(row.user_id), {
        method: 'DELETE'
      }, true);
      if (!removed.ok) throw new Error('Could not remove an outdated administrator');
      await patchProfileRole(row.user_id, 'customer');
    }
  }

  if (configuredAdmin) {
    const email = String(session.user.email || '').trim().toLowerCase();
    const added = await supa('/rest/v1/admin_allowlist?on_conflict=user_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ user_id: session.user.id, email })
    }, true);
    if (!added.ok) throw new Error('Could not register the configured administrator');
    if (session.profile?.role !== 'admin') {
      await patchProfileRole(session.user.id, 'admin');
      session.profile = { ...(session.profile || {}), role: 'admin' };
    }
  } else if (session.profile?.role === 'admin') {
    await patchProfileRole(session.user.id, 'customer');
    session.profile = { ...(session.profile || {}), role: 'customer' };
  }
}

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed' });
  const session = await requireUser(req, res);
  if (!session) return;

  try {
    const allowedEmails = adminEmails();
    const email = String(session.user.email || '').trim().toLowerCase();
    const configuredAdmin = allowedEmails.includes(email);
    await syncAdminAllowlist(session, allowedEmails, configuredAdmin);

    const mr = await supa('/rest/v1/messages?user_id=eq.' + encodeURIComponent(session.user.id) + '&select=id,title,body,read_at,created_at&order=created_at.desc&limit=30', {}, true);
    const messages = mr.ok ? await mr.json() : [];
    return json(res, 200, { user: session.user, profile: session.profile, isAdmin: configuredAdmin, messages });
  } catch (e) {
    return json(res, 500, { error: e.message || 'Account lookup failed' });
  }
};
