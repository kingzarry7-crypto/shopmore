const { json, requireUser, supa, adminEmails, isConfiguredAdmin } = require('./_supabase');

async function patchProfileRole(userId, role) {
  const r = await supa('/rest/v1/profiles?id=eq.' + encodeURIComponent(userId), {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ role })
  }, true);
  if (!r.ok) throw new Error('Could not synchronize administrator profile role');
}

async function syncAdminAllowlist(session, allowedEmails) {
  const rowsResponse = await supa('/rest/v1/admin_allowlist?select=user_id,email', {}, true);
  if (!rowsResponse.ok) {
    const raw = await rowsResponse.text().catch(() => '');
    let detail = {};
    try { detail = raw ? JSON.parse(raw) : {}; } catch {}
    const code = String(detail.code || '');
    const message = String(detail.message || detail.msg || raw || '').toLowerCase();
    if (rowsResponse.status === 404 || code === '42P01' || code === 'PGRST205') {
      throw new Error('Administrator allowlist table is missing. Apply supabase/admin-allowlist.sql to the configured Supabase project.');
    }
    if (rowsResponse.status === 401 || rowsResponse.status === 403 || code === '42501' || message.includes('permission denied')) {
      throw new Error('Supabase denied server access to admin_allowlist. Check that Railway SUPABASE_SERVICE_ROLE_KEY is the service-role key for the same project as SUPABASE_URL. Do not grant anon or authenticated access.');
    }
    throw new Error(`Administrator allowlist query failed (HTTP ${rowsResponse.status}${code ? `, ${code}` : ''}). Check the Railway Supabase server credentials and project URL.`);
  }
  const rows = await rowsResponse.json();

  for (const row of rows) {
    const rowEmail = String(row.email || '').trim().toLowerCase();
    if (!allowedEmails.includes(rowEmail)) {
      const removed = await supa('/rest/v1/admin_allowlist?user_id=eq.' + encodeURIComponent(row.user_id), { method: 'DELETE' }, true);
      if (!removed.ok) throw new Error('Could not remove an outdated administrator');
      await patchProfileRole(row.user_id, 'customer');
    }
  }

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
}

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed' });
  const session = await requireUser(req, res);
  if (!session) return;

  try {
    const allowedEmails = adminEmails();
    const email = String(session.user.email || '').trim().toLowerCase();
    const configuredAdmin = isConfiguredAdmin(email);

    // Customers never need access to the private administrator allowlist.
    // Keep privileged allowlist synchronization on the configured owner path only.
    if (configuredAdmin) await syncAdminAllowlist(session, allowedEmails);

    const mr = await supa('/rest/v1/messages?user_id=eq.' + encodeURIComponent(session.user.id) + '&select=id,title,body,read_at,created_at&order=created_at.desc&limit=30', {}, true);
    const messages = mr.ok ? await mr.json() : [];
    return json(res, 200, { user: session.user, profile: session.profile, isAdmin: configuredAdmin, messages });
  } catch (e) {
    return json(res, 500, { error: e.message || 'Account lookup failed' });
  }
};
