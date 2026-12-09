'use strict';

const { SUPABASE_URL } = require('./_supabase');

function decodeImageKey(value) {
  const token = String(value || '');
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
  const isCjImage = target.protocol === 'https:' && target.hostname === 'cf.cjdropshipping.com' &&
    /^\/[A-Za-z0-9_./%-]+$/.test(target.pathname);
  if (!isShopMoreStorage && !isCjImage) return null;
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
    // Product assets are public-bucket objects. Do not send the service-role key
    // or any database credentials to Storage for a public image download.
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
