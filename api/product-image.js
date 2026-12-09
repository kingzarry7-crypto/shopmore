'use strict';

const { SUPABASE_URL, SERVICE_KEY } = require('./_supabase');
const crypto = require('node:crypto');

function decryptCjImageUrl(token) {
  if (!SERVICE_KEY || !/^[A-Za-z0-9_-]{40,4096}$/.test(token)) return null;
  try {
    const packed = Buffer.from(token, 'base64url');
    if (packed.toString('base64url') !== token || packed.length < 29) return null;
    const key = crypto.createHash('sha256').update(SERVICE_KEY).update('|shopmore-cj-image-proxy-v1').digest();
    const iv = packed.subarray(0, 12);
    const tag = packed.subarray(12, 28);
    const encrypted = packed.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const value = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
    const target = new URL(value);
    if (target.protocol !== 'https:' || target.hostname !== 'cf.cjdropshipping.com' ||
        target.username || target.password || target.hash || target.port) return null;
    if (!/^\/[A-Za-z0-9_./%-]+$/.test(target.pathname) ||
        target.pathname.split('/').some(part => part === '.' || part === '..')) return null;
    return target;
  } catch { return null; }
}

function decodeImageKey(value) {
  const token = String(value || '');
  if (token.startsWith('img_')) return decryptCjImageUrl(token.slice(4));
  if (!/^[A-Za-z0-9_-]{1,4096}$/.test(token)) return null;
  let decoded;
  try { decoded = Buffer.from(token, 'base64url').toString('utf8'); }
  catch { return null; }
  if (!decoded || decoded.length > 8192 || Buffer.from(decoded, 'utf8').toString('base64url') !== token || decoded.includes('\\') || decoded.includes(String.fromCharCode(0))) return null;
  let target;
  try { target = new URL(decoded, SUPABASE_URL); }
  catch { return null; }
  let configured;
  try { configured = new URL(SUPABASE_URL); }
  catch { return null; }
  if (target.username || target.password || target.hash) return null;
  const isShopMoreStorage = target.origin === configured.origin &&
    /^\/storage\/v1\/(?:object|render\/image)\/public\/product-images\/.+/.test(target.pathname);
  if (!isShopMoreStorage) return null;
  if (target.pathname.split('/').some(part => part === '.' || part === '..')) return null;
  return target;
}

module.exports = async function productImage(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).end('Method not allowed');
  }
  if (!SUPABASE_URL) return res.status(503).end('Image service unavailable');
  const target = decodeImageKey(req.query && req.query.key);
  if (!target) return res.status(404).end('Image not found');

  try {
    // Only the server decrypts the opaque CJ token. The service-role key is never
    // sent upstream; both source buckets/CDNs are fetched without credentials.
    const upstream = await fetch(target.toString(), {
      method: req.method,
      headers: { Accept: String(req.headers.accept || 'image/avif,image/webp,image/*,*/*;q=0.8') }
    });
    if (!upstream.ok) return res.status(upstream.status === 404 ? 404 : 502).end('Image unavailable');

    const contentType = upstream.headers.get('content-type') || '';
    if (!contentType.toLowerCase().startsWith('image/')) return res.status(415).end('Unsupported image type');

    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
    for (const header of ['etag', 'last-modified', 'content-length']) {
      const value = upstream.headers.get(header);
      if (value) res.setHeader(header, value);
    }
    if (req.method === 'HEAD') return res.status(200).end();
    const body = Buffer.from(await upstream.arrayBuffer());
    return res.status(200).end(body);
  } catch {
    return res.status(502).end('Image temporarily unavailable');
  }
};

module.exports.decodeImageKey = decodeImageKey;
module.exports.decryptCjImageUrl = decryptCjImageUrl;
