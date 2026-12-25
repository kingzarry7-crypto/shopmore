const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const routePath = require.resolve('../api/admin/broadcast');
const originalLoad = Module._load;
let recipientQuery = '';
let recipientReads = 0;
let newsletterReads = 0;
let broadcastCalls = 0;
let lastEmailPayload = '';
let trackingPatchBody = '';
let trackingPatchUrl = '';
const admin = { user: { id: '11111111-1111-4111-8111-111111111111', email: 'owner@example.com' } };

Module._load = function (request, parent, isMain) {
  if (request === '../_supabase' && parent && parent.filename === routePath) {
    return {
      json(res, status, payload) { res.statusCode = status; res.payload = payload; return payload; },
      SERVICE_KEY: 'test-signing-key',
      async requireAdmin() { return admin; },
      async supa(path) {
        if (path.startsWith('/rest/v1/newsletter_subscribers?')) { newsletterReads += 1; return { ok: true, async json() { return [{ email: 'newsletter@example.com' }, { email: 'opted-in@example.com' }]; } }; }
        if (path.startsWith('/rest/v1/profiles?')) {
          recipientReads += 1;
          recipientQuery = path;
          return { ok: true, async json() { return [{ email: 'opted-in@example.com' }]; } };
        }
        if (path === '/rest/v1/broadcasts') {
          broadcastCalls += 1;
          return { ok: true };
        }
        throw new Error('Unexpected Supabase path: ' + path);
      }
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const handler = require(routePath);
Module._load = originalLoad;

async function call(body) {
  recipientQuery = ''; recipientReads = 0; newsletterReads = 0; broadcastCalls = 0; trackingPatchBody = ''; trackingPatchUrl = '';
  const originalFetch = global.fetch;
  let emailRequests = 0;
  global.fetch = async (url, options = {}) => {
    if (String(url).includes('/domains?')) return { ok: true, async text() { return ''; }, async json() { return { data: [{ id: 'domain_shopmore', name: 'shopmore.best', click_tracking: true }] }; } };
    if (String(url).includes('/domains/domain_shopmore')) { trackingPatchUrl = String(url); trackingPatchBody = String(options.body || ''); return { ok: true, async text() { return ''; }, async json() { return { data: { id: 'domain_shopmore', tracking_subdomain: 'rsend', click_tracking: true } }; } }; }
    emailRequests += 1;
    lastEmailPayload = String(options.body || '');
    return { ok: true, async text() { return ''; }, async json() { const batch = JSON.parse(String(options.body || '[]')); return { data: batch.map((_item, index) => ({ id: 're_test_' + index })) }; } };
  };
  const req = { method: 'POST', body };
  const res = { status(code) { this.statusCode = code; return this; }, json(payload) { this.payload = payload; return payload; } };
  try { await handler(req, res); }
  finally { global.fetch = originalFetch; }
  return { statusCode: res.statusCode, payload: res.payload, recipientQuery, recipientReads, newsletterReads, broadcastCalls, emailRequests, lastEmailPayload, trackingPatchBody, trackingPatchUrl };
}

test('marketing broadcasts reject an all-customer audience before reading recipients or sending email', async () => {
  process.env.RESEND_API_KEY = 'test-key';
  process.env.EMAIL_FROM = 'Shop More <shop@example.com>';
  const result = await call({ audience: 'all', subject: 'Sale', message: 'A promotion' });
  assert.equal(result.statusCode, 400);
  assert.equal(result.recipientReads, 0);
  assert.equal(result.emailRequests, 0);
  assert.equal(result.broadcastCalls, 0);
});

test('marketing broadcasts target only customers with recorded marketing opt-in', async () => {
  process.env.RESEND_API_KEY = 'test-key';
  process.env.EMAIL_FROM = 'Shop More <shop@example.com>';
  const result = await call({ audience: 'subscribers', subject: 'Sale', message: 'A promotion', confirmSend: true, products: [{ title: 'Shoes', slug: 'shoes', price: 10000, image: 'https://shopmore.best/shoes.jpg' }] });
  assert.equal(result.statusCode, 200);
  assert.match(result.recipientQuery, /marketing_opt_in=eq\.true/);
  assert.equal(result.emailRequests, 1);
  assert.equal(result.payload.sent, 2);
  assert.equal(result.newsletterReads, 1);
  assert.match(result.lastEmailPayload, /newsletter@example.com/);
  assert.match(result.lastEmailPayload, /Unsubscribe from marketing emails/);
  assert.match(result.lastEmailPayload, /List-Unsubscribe/);
  assert.match(result.lastEmailPayload, /Shop now/);
});

test('test campaigns send only to the authenticated admin and never query customer recipients', async () => {
  process.env.RESEND_API_KEY = 'test-key';
  process.env.EMAIL_FROM = 'Shop More <shop@example.com>';
  const result = await call({ mode: 'test', subject: 'Preview', message: 'Test only' });
  assert.equal(result.statusCode, 200);
  assert.equal(result.payload.test, true);
  assert.equal(result.payload.recipient, 'owner@example.com');
  assert.equal(result.recipientReads, 0);
  assert.equal(result.broadcastCalls, 0);
  assert.equal(result.emailRequests, 1);
});

test('email broadcast readiness endpoint reports missing provider configuration without exposing secrets', async () => {
  const oldKey = process.env.RESEND_API_KEY, oldFrom = process.env.EMAIL_FROM;
  delete process.env.RESEND_API_KEY; delete process.env.EMAIL_FROM;
  const req = { method: 'GET' };
  const res = { status(code) { this.statusCode = code; return this; }, json(payload) { this.payload = payload; return payload; } };
  try {
    await handler(req, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.payload.configured, false);
    assert.equal(res.payload.providerConfigured, false);
    assert.equal(res.payload.senderConfigured, false);
    assert.doesNotMatch(JSON.stringify(res.payload), /test-key|Bearer|secret/i);
  } finally {
    if (oldKey === undefined) delete process.env.RESEND_API_KEY; else process.env.RESEND_API_KEY = oldKey;
    if (oldFrom === undefined) delete process.env.EMAIL_FROM; else process.env.EMAIL_FROM = oldFrom;
  }
});

test('campaign HTML renders safe pasted image and link markup, branding, and strips unsafe scripts', async () => {
  process.env.RESEND_API_KEY = 'test-key';
  process.env.EMAIL_FROM = 'ShopMore <no-reply@shopmore.best>';
  const result = await call({
    mode: 'test',
    subject: 'ShopMore campaign',
    message: '<h2>Welcome</h2><img src="https://shopmore.best/assets/shopmore-owner-logo.png" alt="ShopMore"><p><a href="https://shopmore.best/">Shop now</a></p><script>alert(1)</script>'
  });
  assert.equal(result.statusCode, 200);
  const html = JSON.parse(result.lastEmailPayload)[0].html;
  assert.match(html, /<h2>Welcome<\/h2>/);
  assert.match(html, /<img src="https:\/\/shopmore\.best\/assets\/shop-more-icon-192\.png"/);
  assert.match(html, /href="https:\/\/shopmore\.best\/"/);
  assert.match(html, /ShopMore/);
  assert.doesNotMatch(html, /<script|alert\(1\)/i);
});
test('campaign message supports Markdown headings, bold text, lists and safe links', async () => {
  process.env.RESEND_API_KEY = 'test-key';
  process.env.EMAIL_FROM = 'ShopMore <no-reply@shopmore.best>';
  const result = await call({ mode: 'test', subject: 'Markdown', message: '# New arrivals\n\n**Shop today**\n- Great products\n[Browse](https://shopmore.best/)' });
  const html = JSON.parse(result.lastEmailPayload)[0].html;
  assert.match(html, /<h2/);
  assert.match(html, /<strong>Shop today<\/strong>/);
  assert.match(html, /<li/);
  assert.match(html, /href="https:\/\/shopmore\.best\/"/);
});

test('admin can configure Resend tracking links to use the ShopMore subdomain', async () => {
  process.env.RESEND_API_KEY = 'test-key';
  process.env.EMAIL_FROM = 'ShopMore <support@shopmore.best>';
  const result = await call({ mode: 'configure-tracking' });
  assert.equal(result.statusCode, 200);
  assert.equal(result.payload.trackingDomain, 'rsend.shopmore.best');
  assert.equal(result.payload.trackingSubdomain, 'rsend');
  assert.equal(result.emailRequests, 0);
  assert.match(result.trackingPatchUrl, /domain_shopmore$/);
  assert.deepEqual(JSON.parse(result.trackingPatchBody), { tracking_subdomain: 'rsend' });
});


test('admin broadcast product picker renders catalogue photos with a safe fallback', () => {
  const fs = require('node:fs');
  const adminHtml = fs.readFileSync(require.resolve('../admin.html'), 'utf8');
  assert.match(adminHtml, /function broadcastProductImage\(p\)/);
  assert.match(adminHtml, /p\?\.image_url\|\|p\?\.image\|\|''/);
  assert.match(adminHtml, /class="broadcast-product-image"/);
  assert.ok(adminHtml.includes("'<img src=\"'+escapeAttr(image)+'\" alt=\"'"));
  assert.match(adminHtml, /loading="lazy"/);
  assert.match(adminHtml, /addEventListener\('error'/);
  assert.match(adminHtml, /fallback\.style\.display='flex'/);
});
