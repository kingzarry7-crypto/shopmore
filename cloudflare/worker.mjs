function isValidAdminPath(value) {
  if (typeof value !== 'string' || value.length < 12) return false;
  if (!value.startsWith('/') || value.endsWith('/')) return false;
  if (value === '/admin' || value === '/admin.html' || value === '/api') return false;
  if (value.startsWith('/api/') || value.startsWith('/assets/')) return false;
  if (value.includes('..') || value.includes('?') || value.includes('#') || value.includes('\\\\')) return false;
  return true;
}

function getBackendOrigin(value) {
  const url = new URL(String(value || ''));
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('API_ORIGIN must be an HTTPS origin');
  }
  if (url.pathname !== '/' || url.search || url.hash) {
    throw new Error('API_ORIGIN must not contain a path, query, or fragment');
  }
  return url.origin;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const adminPath = String(env.ADMIN_PATH || '');
    const isApi = url.pathname === '/api' || url.pathname.startsWith('/api/');
    const isPrivateAdmin = isValidAdminPath(adminPath) && url.pathname === adminPath;

    if (isApi || isPrivateAdmin) {
      let origin;
      try {
        origin = getBackendOrigin(env.API_ORIGIN);
      } catch (error) {
        return Response.json({ error: 'Shop More backend is not configured' }, { status: 503 });
      }

      try {
        const target = new URL(url.pathname + url.search, origin);
        return await fetch(new Request(target, request));
      } catch {
        return Response.json({ error: 'Shop More backend is temporarily unavailable' }, { status: 502 });
      }
    }

    return env.ASSETS.fetch(request);
  }
};
