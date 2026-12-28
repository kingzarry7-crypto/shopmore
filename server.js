const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 3000);
const MAX_BODY = 5 * 1024 * 1024;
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
  '/api/account': './api/account.js',
  '/api/referrals': './api/referrals.js',
  '/api/loyalty': './api/loyalty.js',
  '/api/admin/point-redemptions': './api/admin/point-redemptions.js',
  '/api/preferences': './api/preferences.js',
  '/api/security/login-alert': './api/security/login-alert.js',
  '/api/addresses': './api/addresses.js',
  '/api/messages': './api/messages.js',
  '/api/support/chat': './api/support/chat.js',
  '/api/support/config': './api/support/config.js',
  '/api/support/attachment': './api/support/attachment.js',
  '/api/visual-search': './api/visual-search.js',
  '/api/admin/support': './api/admin/support.js',
  '/api/push-subscriptions': './api/push-subscriptions.js',
  '/api/wishlist': './api/wishlist.js',
  '/api/contact': './api/contact.js',
  '/api/newsletter': './api/newsletter.js',
  '/api/unsubscribe': './api/unsubscribe.js',
  '/api/orders': './api/orders.js',
  '/api/track-order': './api/track-order.js',
  '/api/supplier/plans': './api/supplier/plans.js',
  '/api/supplier/application': './api/supplier/application.js',
  '/api/supplier/plan': './api/supplier/plan.js',
  '/api/supplier/subscription': './api/supplier/subscription.js',
  '/api/supplier/listings': './api/supplier/listings.js',
  '/api/supplier/orders': './api/supplier/orders.js',
  '/api/b2b/orders': './api/b2b/orders.js',
  '/api/b2b/catalogue': './api/b2b/catalogue.js',
  '/api/admin/supplier-settlements': './api/admin/supplier-settlements.js',
  '/api/admin/b2b-orders': './api/admin/b2b-orders.js',
  '/api/admin/b2b-disputes': './api/admin/b2b-disputes.js',
  '/api/admin/b2b-settlement-reviews': './api/admin/b2b-settlement-reviews.js',
  '/api/admin/b2b-finance-report': './api/admin/b2b-finance-report.js',
  '/api/admin/b2b-pilot-readiness': './api/admin/b2b-pilot-readiness.js',
  '/api/admin/b2b-incidents': './api/admin/b2b-incidents.js',
  '/api/admin/supplier-listings': './api/admin/supplier-listings.js',
  '/api/products': './api/products.js',
  '/api/product-image': './api/product-image.js',
  '/api/reviews': './api/reviews.js',
  '/api/admin/reviews': './api/admin/reviews.js',
  '/api/admin/review-invitations': './api/admin/review-invitations.js',
  '/api/flutterwave/create': './api/flutterwave/create.js',
  '/api/flutterwave/verify': './api/flutterwave/verify.js',
  '/api/flutterwave/webhook': './api/flutterwave/webhook.js',
  '/api/admin/dashboard': './api/admin/dashboard.js',
  '/api/admin/visitor-analytics': './api/admin/visitor-analytics.js',
  '/api/admin/products': './api/admin/products.js',
  '/api/admin/product-imports': './api/admin/product-imports.js',
  '/api/admin/auto-dropshipping': './api/admin/auto-dropshipping.js',
  '/api/admin/product-imports/enrich': './api/admin/product-imports/enrich.js',
  '/api/admin/jumia/import': './api/admin/jumia/import.js',
  '/api/admin/supplier-connections': './api/admin/supplier-connections.js',
  '/api/admin/supplier-verification': './api/admin/supplier-verification.js',
  '/api/admin/referrals': './api/admin/referrals.js',
  '/api/admin/supplier-imports': './api/admin/supplier-imports.js',
  '/api/admin/aliexpress/search': './api/admin/aliexpress/search.js',
  '/api/admin/aliexpress/product': './api/admin/aliexpress/product.js',
  '/api/admin/aliexpress/shipping-quote': './api/admin/aliexpress/shipping-quote.js',
  '/api/admin/aliexpress/import': './api/admin/aliexpress/import.js',
  '/api/admin/alibaba/suppliers': './api/admin/alibaba/suppliers.js',
  '/api/admin/alibaba/supplier-products': './api/admin/alibaba/supplier-products.js',
  '/api/admin/cjdropshipping/search': './api/admin/cjdropshipping/search.js',
  '/api/admin/cjdropshipping/test': './api/admin/cjdropshipping/test.js',
  '/api/admin/cjdropshipping/product': './api/admin/cjdropshipping/product.js',
  '/api/admin/cjdropshipping/shipping-quote': './api/admin/cjdropshipping/shipping-quote.js',
  '/api/admin/cjdropshipping/import': './api/admin/cjdropshipping/import.js',
  '/api/admin/cjdropshipping/sync-variants': './api/admin/cjdropshipping/sync-variants.js',
  '/api/admin/orders': './api/admin/orders.js',
  '/api/admin/messages': './api/admin/messages.js',
  '/api/admin/notifications': './api/admin/notifications.js',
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
  '/api/hero-banners': './api/hero-banners.js',
  '/api/admin/hero-banners': './api/admin/hero-banners.js',
  '/api/admin/gadget-spotlight': './api/admin/gadget-spotlight.js',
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
    if (req.method === 'GET' || req.method === 'HEAD') return resolve(undefined);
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
      if (String(req.url || '').split('?')[0] === '/api/flutterwave/webhook') req.rawBody = raw;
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
  // Prevent application code or middleware from disclosing the runtime/server identity.
  const blockedDisclosureHeaders = new Set(['server', 'x-powered-by', 'x-aspnet-version', 'x-aspnetmvc-version']);
  for (const name of blockedDisclosureHeaders) res.removeHeader(name);
  const originalSetHeader = res.setHeader.bind(res);
  res.setHeader = (name, value) => blockedDisclosureHeaders.has(String(name).toLowerCase()) ? res : originalSetHeader(name, value);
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
  if (pathname === '/seller' || pathname === '/seller/' || pathname === '/seller.html') return sendText(res, 404, 'Not found');
  if (isPrivateAdminPath(pathname)) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendText(res, 405, 'Method not allowed');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    if (parsed.searchParams.get('manifest') === '1') {
      const manifest = {
        id: ADMIN_PATH,
        name: 'ShopMore Admin',
        short_name: 'ShopMore Admin',
        description: 'Private ShopMore administration shortcut',
        start_url: ADMIN_PATH,
        scope: '/',
        display: 'standalone',
        background_color: '#ffffff',
        theme_color: '#0b1220',
        icons: [
          { src: '/assets/shop-more-icon-192.png?v=20261207-owner-logo', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/assets/shop-more-icon-512.png?v=20261207-owner-logo', sizes: '512x512', type: 'image/png', purpose: 'any' },
          
        ]
      };
      if (req.method === 'HEAD') {
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
        return res.end();
      }
      return sendText(res, 200, JSON.stringify(manifest), 'application/manifest+json; charset=utf-8');
    }
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    if (staticFile(res, path.join(ROOT, 'admin.html'))) return;
    return sendText(res, 404, 'Not found');
  }
  // Railway's Node server must expose only the same public storefront surface
  // that the Cloudflare build publishes. Never serve arbitrary repository files.
  const segments = pathname.split('/').filter(Boolean);
  if (segments.some(segment => segment.startsWith('.'))) return sendText(res, 404, 'Not found');
  const relative = segments.join('/');
  const publicRootFiles = new Set([
    'index.html', 'storefront-settings.js', 'support-chat.js', 'support-chat.css',
    'shopmore-assistant-avatar.jpg', 'shopmore-assistant-avatar.svg',
    'manifest.webmanifest', 'service-worker.js', 'robots.txt',
    'privacy.html', 'terms.html', 'shipping.html', 'supplier-application.html', 'seller-dashboard.html', 'supplier-listings.html', 'supplier-orders.html', 'seller-messages.html', 'seller-settings.html', 'wholesale.html'
  ]);
  const allowedAssetExtensions = new Set([
    '.html', '.css', '.js', '.json', '.svg', '.png', '.jpg', '.jpeg',
    '.webp', '.ico', '.txt', '.webmanifest'
  ]);
  const isPublicRootFile = publicRootFiles.has(relative);
  const isPublicAsset = relative.startsWith('assets/') &&
    !segments.slice(1).some(segment => segment.startsWith('.')) &&
    allowedAssetExtensions.has(path.extname(relative).toLowerCase());
  if (isPublicRootFile || isPublicAsset) {
    const candidate = path.resolve(ROOT, relative);
    if (candidate.startsWith(ROOT + path.sep) && staticFile(res, candidate)) return;
  }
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
