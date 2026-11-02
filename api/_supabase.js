const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const ANON_KEY = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || '';

function json(res, status, payload) { return res.status(status).json(payload); }

async function supa(path, options = {}, useService = true) {
  if (!SUPABASE_URL) throw new Error('SUPABASE_URL is not configured');
  const key = useService ? SERVICE_KEY : ANON_KEY;
  if (!key) throw new Error(useService ? 'SUPABASE_SERVICE_ROLE_KEY is not configured' : 'SUPABASE_ANON_KEY is not configured');
  const headers = { ...(options.headers || {}), apikey: key, Authorization: (options.headers && options.headers.Authorization) || `Bearer ${key}` };
  if (options.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
  return fetch(`${SUPABASE_URL}${path}`, { ...options, headers });
}

function tokenFrom(req) {
  const value = String(req.headers.authorization || '');
  return value.startsWith('Bearer ') ? value.slice(7).trim() : '';
}

async function currentUser(req) {
  const token = tokenFrom(req);
  if (!token || !SUPABASE_URL || !ANON_KEY) return null;
  const r = await supa('/auth/v1/user', { headers: { Authorization: `Bearer ${token}`, apikey: ANON_KEY } }, false);
  if (!r.ok) return null;
  return { token, user: await r.json() };
}

async function profileFor(userId) {
  const r = await supa(`/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}&select=*`, {}, true);
  if (!r.ok) throw new Error(`Profile lookup failed: ${r.status}`);
  const rows = await r.json();
  return rows[0] || null;
}

function adminEmails() {
  return String(process.env.ADMIN_EMAILS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
}

function isConfiguredAdmin(email) {
  return adminEmails().includes(String(email || '').trim().toLowerCase());
}

async function requireUser(req, res) {
  try {
    const auth = await currentUser(req);
    if (!auth) { json(res, 401, { error: 'Login required' }); return null; }
    const profile = await profileFor(auth.user.id);
    return { ...auth, profile };
  } catch (err) { json(res, 500, { error: err.message || 'Authentication error' }); return null; }
}

async function requireAdmin(req, res) {
  const session = await requireUser(req, res);
  if (!session) return null;
  const email = String(session.user.email || '').toLowerCase();
  const configuredAdmin = isConfiguredAdmin(email);
  // Admin access is an explicit server-side email allowlist; a stale profile role is never enough.
  if (!configuredAdmin) { json(res, 403, { error: 'Admin access required' }); return null; }
  if (session.profile?.role !== 'admin') {
    try {
      const r = await supa(`/rest/v1/profiles?id=eq.${encodeURIComponent(session.user.id)}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ role: 'admin' })
      }, true);
      if (r.ok) session.profile = { ...(session.profile || {}), role: 'admin' };
    } catch {}
  }
  return session;
}

module.exports = { SUPABASE_URL, SERVICE_KEY, ANON_KEY, json, supa, currentUser, profileFor, adminEmails, isConfiguredAdmin, requireUser, requireAdmin, tokenFrom };
