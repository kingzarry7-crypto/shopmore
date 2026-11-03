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

async function proxyToBackend(request, url, env) {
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
  async scheduled(_controller, env, context) {
    const task = async () => {
      const secret = String(env.CRON_SECRET || '').trim();
      if (!secret) throw new Error('CRON_SECRET is not configured for scheduled payment cleanup');
      const origin = getBackendOrigin(env.API_ORIGIN);
      const response = await fetch(new URL('/api/cron/release-expired', origin).toString(), {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + secret, Accept: 'application/json' }
      });
      if (!response.ok) {
        const detail = (await response.text()).slice(0, 200);
        throw new Error('Scheduled payment cleanup failed (HTTP ' + response.status + '): ' + detail);
      }
      return response.json();
    };
    const pending = task();
    if (context && typeof context.waitUntil === 'function') context.waitUntil(pending);
    else await pending;
  },
  async fetch(request, env) {
    const url = new URL(request.url);
    const adminPath = String(env.ADMIN_PATH || '');
    const isApi = url.pathname === '/api' || url.pathname.startsWith('/api/');
    const isPrivateAdmin = isValidAdminPath(adminPath) && url.pathname === adminPath;

    if (url.pathname === '/admin' || url.pathname === '/admin/' || url.pathname === '/admin.html') {
      return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } });
    }

    // API and the explicitly configured private admin route always go to the backend.
    if (isApi || isPrivateAdmin) return proxyToBackend(request, url, env);

    // The private admin HTML and its helper script are deliberately excluded from
    // the public asset bundle. On an asset miss, ask the backend, which alone knows
    // ADMIN_PATH and serves the dashboard only for that exact private URL.
    if (env.ASSETS) {
      const assetResponse = await env.ASSETS.fetch(request);
      if (assetResponse.status !== 404) return injectProductDetailStyles(assetResponse);
      return proxyToBackend(request, url, env);
    }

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
