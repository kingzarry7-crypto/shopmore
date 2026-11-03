function isValidAdminPath(value) {
  if (typeof value !== 'string' || value.length < 12) return false;
  if (!value.startsWith('/') || value.endsWith('/')) return false;
  if (value === '/admin' || value === '/admin.html' || value === '/api') return false;
  if (value.startsWith('/api/') || value.startsWith('/assets/')) return false;
  if (value.includes('..') || value.includes('?') || value.includes('#') || value.includes('\\')) return false;
  return true;
}

function getBackendOrigin(value) {
  const url = new URL(String(value || ''));
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('API_ORIGIN must be an HTTPS origin');
  if (url.pathname !== '/' || url.search || url.hash) throw new Error('API_ORIGIN must be an origin only');
  return url.origin;
}

function injectProductDetailStyles(response) {
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('text/html')) return response;
  return new HTMLRewriter()
    .on('head', {
      element(element) {
        element.append('<link rel="stylesheet" href="/assets/product-detail.css">', { html: true });
      }
    })
    .transform(response);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const adminPath = String(env.ADMIN_PATH || '');
    const isApi = url.pathname === '/api' || url.pathname.startsWith('/api/');
    const isPrivateAdmin = isValidAdminPath(adminPath) && url.pathname === adminPath;

    if (url.pathname === '/admin' || url.pathname === '/admin/' || url.pathname === '/admin.html') {
      return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } });
    }

    if (isApi || isPrivateAdmin) {
      let origin;
      try { origin = getBackendOrigin(env.API_ORIGIN); }
      catch { return Response.json({ error: 'Shop More backend is not configured' }, { status: 503 }); }
      try {
        const target = new URL(url.pathname + url.search, origin);
        return await fetch(new Request(target, request));
      } catch {
        return Response.json({ error: 'Shop More backend is temporarily unavailable' }, { status: 502 });
      }
    }

    // If deployed with Workers Static Assets, serve the local asset binding.
    if (env.ASSETS) return injectProductDetailStyles(await env.ASSETS.fetch(request));

    // Safe fallback for direct API deployments: serve only public files from this repository.
    // Cloudflare caches these responses so GitHub is not fetched on every visit.
    if (url.pathname.includes('..') || url.pathname.includes('\\') || url.pathname.startsWith('//')) {
      return new Response('Not found', { status: 404 });
    }
    const path = url.pathname === '/' ? 'index.html' : url.pathname.replace(/^\/+/, '');
    if (path.split('/').some(part => !part || part.startsWith('.') || part === 'admin.html' || part === 'server.js')) {
      return new Response('Not found', { status: 404 });
    }
    const upstream = new URL('https://raw.githubusercontent.com/kingzarry7-crypto/shopmore/main/' + path);
    try {
      const response = await fetch(upstream.toString(), { cf: { cacheEverything: true, cacheTtl: 300 } });
      if (!response.ok) return new Response('Not found', { status: 404 });
      const headers = new Headers(response.headers);
      headers.set('Cache-Control', 'public, max-age=300, s-maxage=3600');
      headers.set('X-Content-Type-Options', 'nosniff');
      return injectProductDetailStyles(new Response(response.body, { status: 200, headers }));
    } catch {
      return new Response('Storefront temporarily unavailable', { status: 502 });
    }
  }
};
