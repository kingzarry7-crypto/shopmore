'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

process.env.SUPABASE_URL = 'https://shopmore-test.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-shopmore-service-key-for-image-proxy';
const { rewriteProductImageUrl, rewriteProductImages, rewritePublicSupplierText, rewriteSupplierImageReferences } = require('../api/products');
const { decodeImageKey } = require('../api/product-image');
const fs = require('node:fs');
const path = require('node:path');
const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const worker = fs.readFileSync(path.join(__dirname, '..', 'cloudflare', 'worker.mjs'), 'utf8');

test('product catalogue rewrites Supabase public image URLs to ShopMore URLs', () => {
  const original = 'https://shopmore-test.supabase.co/storage/v1/object/public/product-images/phone%20front.webp';
  const rewritten = rewriteProductImageUrl(original);
  assert.match(rewritten, /^https:\/\/shopmore\.best\/images\/[A-Za-z0-9_-]+$/);
  const key = rewritten.split('/').pop();
  const decoded = decodeImageKey(key);
  assert.ok(decoded);
  assert.equal(decoded.origin, 'https://shopmore-test.supabase.co');
  assert.equal(decoded.pathname, '/storage/v1/object/public/product-images/phone%20front.webp');
});

test('all product gallery images and the primary image are rewritten consistently', () => {
  const product = rewriteProductImages({
    image_url: 'https://shopmore-test.supabase.co/storage/v1/object/public/product-images/main.jpg',
    images: [
      'https://shopmore-test.supabase.co/storage/v1/object/public/product-images/one.jpg',
      'https://images.example.com/external.jpg'
    ]
  });
  assert.match(product.image_url, /^https:\/\/shopmore\.best\/images\//);
  assert.match(product.images[0], /^https:\/\/shopmore\.best\/images\//);
  assert.equal(product.images[1], 'https://images.example.com/external.jpg');
});

test('image proxy rejects arbitrary hosts, private storage paths and malformed tokens', () => {
  const encode = value => Buffer.from(value).toString('base64url');
  assert.equal(decodeImageKey(encode('https://attacker.example/storage/v1/object/public/product-images/a.jpg')), null);
  assert.equal(decodeImageKey(encode('https://shopmore-test.supabase.co/storage/v1/object/sign/private/a.jpg?token=x')), null);
  assert.equal(decodeImageKey('not-a-valid-token!'), null);
});

test('image proxy accepts only public object and public image-render paths', () => {
  const encode = value => Buffer.from(value).toString('base64url');
  assert.ok(decodeImageKey(encode('/storage/v1/object/public/product-images/a.jpg')));
  assert.ok(decodeImageKey(encode('/storage/v1/render/image/public/product-images/a.jpg?width=600')));
  assert.equal(decodeImageKey(encode('/storage/v1/object/public/product-images/../profile-avatars/private.jpg')), null);
  assert.equal(decodeImageKey(encode('/storage/v1/object/public/hero-banners/banner.jpg')), null);
});

test('Node backend registers the same-origin product image proxy endpoint', () => {
  assert.ok(server.includes("'/api/product-image': './api/product-image.js'"));
});

test('image proxy streams a public image without sending Supabase credentials', async () => {
  const handler = require('../api/product-image');
  const originalFetch = global.fetch;
  let requestedUrl = '';
  let requestedHeaders = {};
  global.fetch = async (url, options) => {
    requestedUrl = String(url);
    requestedHeaders = options.headers || {};
    return new Response(Buffer.from('image-bytes'), {
      status: 200,
      headers: { 'Content-Type': 'image/jpeg', ETag: '"image-v1"' }
    });
  };
  const response = {
    statusCode: 200,
    headers: {},
    body: null,
    status(code) { this.statusCode = code; return this; },
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    end(body) { this.body = body; return this; }
  };
  try {
    const key = Buffer.from('/storage/v1/object/public/product-images/test.jpg').toString('base64url');
    await handler({ method: 'GET', query: { key }, headers: {} }, response);
    assert.equal(response.statusCode, 200);
    assert.equal(response.headers['content-type'], 'image/jpeg');
    assert.match(response.headers['cache-control'], /s-maxage=86400/);
    assert.equal(response.body.toString(), 'image-bytes');
    assert.equal(requestedUrl, 'https://shopmore-test.supabase.co/storage/v1/object/public/product-images/test.jpg');
    assert.equal(Object.keys(requestedHeaders).some(name => /authorization|apikey/i.test(name)), false);
  } finally {
    global.fetch = originalFetch;
  }
});

test('Cloudflare routes ShopMore image URLs through the backend proxy with edge caching', () => {
  assert.ok(worker.includes('const productImageMatch = url.pathname.match('));
  assert.ok(worker.includes("'/api/product-image?key='"));
  assert.ok(worker.includes('cacheEverything: true, cacheTtl: 86400'));
});

test('CJ product image CDN URLs are rewritten and proxied without exposing the source host', () => {
  const source = 'https://cf.cjdropshipping.com/17182368/2406130734050321600.jpg';
  const rewritten = rewriteProductImageUrl(source);
  assert.match(rewritten, /^https:\/\/shopmore\.best\/images\//);
  const token = rewritten.split('/').pop();
  assert.ok(token.startsWith('img_'));
  assert.ok(!Buffer.from(token.slice(4), 'base64url').toString('utf8').includes('cjdropshipping'));
  const decoded = decodeImageKey(token);
  assert.ok(decoded);
  assert.equal(decoded.hostname, 'cf.cjdropshipping.com');
  assert.equal(decoded.pathname, '/17182368/2406130734050321600.jpg');
});

test('public product descriptions hide CJ and dropshipping references and rewrite embedded CJ image URLs', () => {
  const source = '<p>CJdropshipping dropshipping product</p><img src="https://cf.cjdropshipping.com/abc/item.jpg">';
  const result = rewritePublicSupplierText(rewriteSupplierImageReferences(source));
  assert.doesNotMatch(result, /CJdropshipping|dropshipping|cf\.cjdropshipping\.com/i);
  assert.match(result, /src="https:\/\/shopmore\.best\/images\//);
});

test('CJ image proxy rejects other supplier hosts and non-image domains', () => {
  const encode = value => Buffer.from(value).toString('base64url');
  assert.equal(decodeImageKey(encode('https://www.cjdropshipping.com/account')), null);
  assert.equal(decodeImageKey(encode('https://cf.aliexpress.com/item.jpg')), null);
});

test('public product objects sanitize CJ references across title, brand, description and variants', () => {
  const result = rewriteProductImages({
    title: 'CJdropshipping summer bag',
    brand: 'CJ supplier',
    category: 'CJ dropshipping accessories',
    badge: 'CJ warehouse special',
    shipping_origin: 'CJdropshipping warehouse',
    description: '<p>Ships by drop shipping</p><img src="https://cf.cjdropshipping.com/a/bag.jpg">',
    image_url: 'https://cf.cjdropshipping.com/a/main.jpg',
    options: ['CJ dropshipping option'],
    images: ['https://cf.cjdropshipping.com/a/gallery.jpg'],
    variants: [{ title: 'CJ warehouse option', sku: 'CJ supplier code', attributes: { option: 'CJ choice', nested: { fulfilment: 'drop shipping', label: 'CJdropshipping' }, choices: ['CJ option', 'dropshipping choice'] }, image_url: 'https://cf.cjdropshipping.com/a/variant.jpg' }]
  });
  assert.doesNotMatch(JSON.stringify(result), /CJdropshipping|cjdropshipping\.com|drop shipping|CJ supplier|CJ warehouse/i);
  assert.match(result.image_url, /^https:\/\/shopmore\.best\/images\/img_/);
  assert.match(result.images[0], /^https:\/\/shopmore\.best\/images\/img_/);
  assert.match(result.variants[0].image_url, /^https:\/\/shopmore\.best\/images\/img_/);
  assert.doesNotMatch(JSON.stringify(result.variants[0].attributes), /CJ|drop\s*shipping|cjdropshipping\.com/i);
  assert.equal(result.variants[0].attributes.option, 'choice');
  assert.equal(result.variants[0].attributes.nested.fulfilment, '');
  assert.equal(result.variants[0].attributes.nested.label, 'ShopMore');
});

test('CJ image proxy fetches only the decrypted CDN URL without forwarding credentials', async () => {
  const handler = require('../api/product-image');
  const originalFetch = global.fetch;
  let requestedUrl = '';
  let requestedHeaders = {};
  global.fetch = async (url, options) => {
    requestedUrl = String(url);
    requestedHeaders = options.headers || {};
    return new Response(Buffer.from('cj-image'), { status: 200, headers: { 'Content-Type': 'image/jpeg' } });
  };
  const response = {
    statusCode: 200, headers: {}, body: null,
    status(code) { this.statusCode = code; return this; },
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    end(body) { this.body = body; return this; }
  };
  try {
    const source = 'https://cf.cjdropshipping.com/abc/item.jpg';
    const crypto = require('node:crypto');
    const derived = crypto.createHash('sha256').update(process.env.SUPABASE_SERVICE_ROLE_KEY).update('|shopmore-cj-image-proxy-v1').digest();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', derived, iv);
    const encrypted = Buffer.concat([cipher.update(source, 'utf8'), cipher.final()]);
    const key = 'img_' + Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
    await handler({ method: 'GET', query: { key }, headers: {} }, response);
    assert.equal(response.statusCode, 200);
    assert.equal(requestedUrl, source);
    assert.equal(response.body.toString(), 'cj-image');
    assert.equal(Object.keys(requestedHeaders).some(name => /authorization|apikey/i.test(name)), false);
  } finally {
    global.fetch = originalFetch;
  }
});

test('unrecognized CJ domains are removed rather than exposed as public image links', () => {
  assert.equal(rewriteProductImageUrl('https://img.cjdropshipping.com/item.jpg'), '');
  const result = rewriteSupplierImageReferences('<a href="https://www.cjdropshipping.com/product/123">Supplier page</a>');
  assert.doesNotMatch(result, /cjdropshipping\.com/i);
});

test('public product API selects variant image URLs so they can be rewritten before response', () => {
  const api = fs.readFileSync(path.join(__dirname, '..', 'api', 'products.js'), 'utf8');
  assert.match(api, /product_variants\?select=[^']*image_url/);
  assert.ok(api.includes('shipping_origin: rewritePublicSupplierText(product.shipping_origin)'));
});
