const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 3000);
const MAX_BODY = 2 * 1024 * 1024;
const ADMIN_PATH = String(process.env.ADMIN_PATH || '').trim();

function isPrivateAdminPath(pathname) {
  if (!ADMIN_PATH || ADMIN_PATH.length < 12) return false;
  if (!ADMIN_PATH.startsWith('/') || ADMIN_PATH.endsWith('/')) return false;
  if (ADMIN_PATH === '/admin' || ADMIN_PATH === '/admin.html' || ADMIN_PATH === '/api') return false;
  if (ADMIN_PATH.startsWith('/api/') || ADMIN_PATH.startsWith('/assets/')) return false;
  if (ADMIN_PATH.includes('?') || ADMIN_PATH.includes('#') || ADMIN_PATH.includes('\\\\') || ADMIN_PATH.includes('..')) return false;
  return pathname === ADMIN_PATH;
}

const API_ROUTES = {
  '/api/config': './api/config.js',
  '/api/health': './api/health.js',
  '/api/me': './api/me.js',
  '/api/profile': './api/profile.js',
  '/api/preferences': './api/preferences.js',
  '/api/addresses': './api/addresses.js',
  '/api/messages': './api/messages.js',
  '/api/push-subscriptions': './api/push-subscriptions.js',
  '/api/wishlist': './api/wishlist.js',
  '/api/contact': './api/contact.js',
  '/api/newsletter': './api/newsletter.js',
  '/api/orders': './api/orders.js',
  '/api/track-order': './api/track-order.js',
  '/api/products': './api/products.js',
  '/api/reviews': './api/reviews.js',
  '/api/admin/reviews': './api/admin/reviews.js',
  '/api/opay/create': './api/opay/create.js',
  '/api/flutterwave/create': './api/flutterwave/create.js',
  '/api/flutterwave/verify': './api/flutterwave/verify.js',
  '/api/opay/status': './api/opay/status.js',
  '/api/flutterwave/webhook': './api/flutterwave/webhook.js',
  '/api/opay/callback': './api/opay/callback.js',
  '/api/admin/dashboard': './api/admin/dashboard.js',
  '/api/admin/products': './api/admin/products.js',
  '/api/admin/orders': './api/admin/orders.js',
  '/api/admin/messages': './api/admin/messages.js',
  '/api/admin/broadcast': './api/admin/broadcast.js',
  '/api/admin/abandoned-carts': './api/admin/abandoned-carts.js',
  '/api/admin/coupons': './api/admin/coupons.js',
  '/api/admin/promotions': './api/admin/promotions.js',
  '/api/admin/customers': './api/admin/customers.js',
  '/api/admin/delivery': './api/admin/delivery.js',
  '/api/admin/inventory': './api/admin/inventory.js',
  '/api/admin/inventory-history': './api/admin/inventory-history.js',
  '/api/admin/order-activity': './api/admin/order-activity.js',
  '/api/admin/refund-order': './api/admin/refund-order.js',
  '/api/admin/reject-payment': './api/admin/reject-payment.js',
  '/api/admin/store-settings': './api/admin/store-settings.js',
  '/api/admin/verify-payment': './api/admin/verify-payment.js',
  '/api/admin/auth/send-code': './api/admin/auth/send-code.js',
  '/api/internal/averentia/send-otp': './api/internal/averentia/send-otp.js',
  '/api/abandoned-cart': './api/abandoned-cart.js',
  '/api/promotions': './api/promotions.js',
  '/api/store-settings': './api/store-settings.js',
  '/api/cron/release-expired': './api/cron/release-expired.js'
};

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(body);
}

function sendText(res, status, text, type='text/plain; charset=utf-8') {
  res.statusCode = status;
  res.setHeader('Content-Type', type);
  res.end(text);
}

function makeResponse(res) {
  return {
    status(code) { res.statusCode = code; return this; },
    setHeader(name, value) { res.setHeader(name, value); return this; },
    json(payload) {
      const body = JSON.stringify(payload);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end(body);
      return this;
    },
    end(body='') { res.end(body); return this; }
  };
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'DELETE') return resolve(undefined);
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('Request body too large'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve(undefined);
      const contentType = String(req.headers['content-type'] || '').toLowerCase();
      if (contentType.includes('application/json')) {
        try { resolve(JSON.parse(raw)); }
        catch { reject(Object.assign(new Error('Invalid JSON body'), { statusCode: 400 })); }
      } else resolve(raw);
    });
    req.on('error', reject);
  });
}

function safePath(urlPath) {
  const decoded = decodeURIComponent(urlPath);
  if (decoded.includes(String.fromCharCode(0)) || decoded.includes('..')) return null;
  return decoded;
}

function mime(file) {
  const ext = path.extname(file).toLowerCase();
  return {
    '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
    '.txt': 'text/plain; charset=utf-8'
  }[ext] || 'application/octet-stream';
}

function staticFile(res, file) {
  try {
    const stat = fs.statSync(file);
    if (!stat.isFile()) return false;
    res.statusCode = 200;
    res.setHeader('Content-Type', mime(file));
    res.setHeader('Cache-Control', file.endsWith('.html') ? 'no-store' : 'public, max-age=3600');
    fs.createReadStream(file).pipe(res);
    return true;
  } catch { return false; }
}

async function handleApi(req, res, pathname, parsedUrl) {
  const relative = API_ROUTES[pathname];
  if (!relative) return false;
  try {
    req.query = Object.fromEntries(parsedUrl.searchParams.entries());
    req.body = await parseBody(req);
    const handler = require(path.join(ROOT, relative));
    if (typeof handler !== 'function') throw new Error('API handler is invalid');
    await handler(req, makeResponse(res));
  } catch (err) {
    if (res.writableEnded) return true;
    sendJson(res, Number(err.statusCode) || 500, { error: err.message || 'Internal server error' });
  }
  return true;
}

async function handle(req, res) {
  const host = String(req.headers.host || '');
  const parsed = new URL(req.url || '/', 'http://' + (host || 'localhost'));
  const pathname = safePath(parsed.pathname);
  if (!pathname) return sendJson(res, 400, { error: 'Invalid path' });
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
    return res.end();
  }
  if (pathname.startsWith('/api/')) {
    const handled = await handleApi(req, res, pathname, parsed);
    if (handled) return;
    return sendJson(res, 404, { error: 'API route not found' });
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 405, { error: 'Method not allowed' });
  if (pathname === '/admin' || pathname === '/admin/' || pathname === '/admin.html') return sendText(res, 404, 'Not found');
  if (isPrivateAdminPath(ADMIN_PATH) && pathname === ADMIN_PATH + '/manifest.webmanifest') {
    const manifest = {
      id: ADMIN_PATH,
      name: 'ShopMore Admin',
      short_name: 'ShopMore Admin',
      description: 'Private ShopMore store management dashboard',
      start_url: ADMIN_PATH,
      scope: ADMIN_PATH,
      display: 'standalone',
      display_override: ['standalone', 'minimal-ui'],
      background_color: '#0b1220',
      theme_color: '#0b1220',
      icons: [{ src: '/assets/shop-more-app-icon-v2.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }]
    };
    return sendText(res, 200, JSON.stringify(manifest), 'application/manifest+json; charset=utf-8');
  }
  if (isPrivateAdminPath(ADMIN_PATH) && pathname === ADMIN_PATH + '/sw.js') {
    res.setHeader('Service-Worker-Allowed', ADMIN_PATH);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return sendText(res, 200, fs.readFileSync(path.join(ROOT, 'admin-pwa-sw.js'), 'utf8'), 'application/javascript; charset=utf-8');
  }
  if (pathname === '/seller' || pathname === '/seller/' || pathname === '/seller.html') return sendText(res, 404, 'Not found');
  if (isPrivateAdminPath(pathname)) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendText(res, 405, 'Method not allowed');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    const adminManifestHref = ADMIN_PATH.split('/').map(encodeURIComponent).join('/') + '/manifest.webmanifest';
    const adminHtml = fs.readFileSync(path.join(ROOT, 'admin.html'), 'utf8').replace(
      'id="admin-app-manifest" rel="manifest" href=""',
      'id="admin-app-manifest" rel="manifest" href="' + adminManifestHref + '"'
    );
    return sendText(res, 200, adminHtml, 'text/html; charset=utf-8');
  }
  const candidate = path.join(ROOT, pathname.replace(/^\/+/, ''));
  if (candidate.startsWith(ROOT) && staticFile(res, candidate)) return;
  if (!pathname.includes('.') && staticFile(res, path.join(ROOT, 'index.html'))) return;
  return sendText(res, 404, 'Not found');
}

const server = http.createServer((req, res) => {
  handle(req, res).catch(err => {
    if (!res.writableEnded) sendJson(res, 500, { error: err.message || 'Internal server error' });
  });
});
server.listen(PORT, '0.0.0.0', () => console.log('Shop More server listening on 0.0.0.0:' + PORT));

async function cleanupExpiredOrders() {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return;
  try {
    const { cleanupExpiredOrders } = require('./api/_cleanup');
    const result = await cleanupExpiredOrders();
    if (result.scanned) console.log('Expired order cleanup:', result);
  } catch (err) { console.error('Expired order cleanup failed:', err.message); }
}
const cleanupTimer = setInterval(cleanupExpiredOrders, 10 * 60 * 1000);
cleanupTimer.unref();
cleanupExpiredOrders();
process.on('SIGTERM', () => server.close(() => process.exit(0)));
process.on('SIGINT', () => server.close(() => process.exit(0)));
