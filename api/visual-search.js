const { json, supa } = require('./_supabase');

const requests = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const old = requests.get(ip);
  if (!old || now - old.start > 10 * 60 * 1000) {
    requests.set(ip, { start: now, count: 1 });
    return false;
  }
  old.count += 1;
  return old.count > 8;
}
function parseBody(req) {
  return typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
}
function imagePayload(value) {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(String(value || ''));
  if (!match) throw new Error('Choose a JPG, PNG or WEBP product image.');
  const buffer = Buffer.from(match[2], 'base64');
  if (!buffer.length || buffer.length > 3 * 1024 * 1024) throw new Error('Each scan image must be smaller than 3 MB.');
  const mime = match[1].toLowerCase();
  const valid = mime === 'image/jpeg'
    ? buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
    : mime === 'image/png'
      ? buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      : buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP';
  if (!valid) throw new Error('The selected file is not a valid image.');
  return { dataUrl: String(value), mime };
}

module.exports = async function visualProductSearch(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
  try {
    const ip = String(req.headers?.['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0];
    if (rateLimited(ip)) return json(res, 429, { error: 'Too many scans. Please wait a few minutes and try again.' });

    const body = parseBody(req);
    const image = imagePayload(body.image);
    const note = String(body.note || '').trim().slice(0, 300);
    const apiKey = String(process.env.OPENAI_API_KEY || process.env.AI_API_KEY || '').trim();
    if (!apiKey) return json(res, 503, {
      error: 'Visual matching is temporarily unavailable. You can still send this picture to ShopMore as a product request.'
    });

    const catalogResponse = await supa(
      '/rest/v1/products?active=eq.true&seller_id=is.null&select=id,slug,title,category,description,price,stock,image_url&order=created_at.desc&limit=250',
      {},
      true
    );
    if (!catalogResponse.ok) throw new Error('The ShopMore product catalogue is temporarily unavailable.');
    const catalog = await catalogResponse.json();
    if (!Array.isArray(catalog) || !catalog.length) return json(res, 200, { matches: [], scanned: true });

    const compactCatalog = catalog.map(product => ({
      id: String(product.id),
      title: String(product.title || '').slice(0, 180),
      category: String(product.category || '').slice(0, 80),
      description: String(product.description || '').slice(0, 240),
      price: Number(product.price) || 0,
      stock: Number(product.stock) || 0
    }));

    const model = String(process.env.OPENAI_VISION_MODEL || process.env.OPENAI_MODEL || 'gpt-4o-mini').trim();
    const visionResponse = await fetch(
      String(process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '') + '/chat/completions',
      {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          temperature: 0,
          max_tokens: 500,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content: 'You are ShopMore visual product search. Compare the customer photo with ONLY the supplied active ShopMore catalogue. Return JSON only: {"matches":[{"id":"exact catalogue id","confidence":0.0,"reason":"short visual match reason"}]}. Return up to 4 genuinely similar products, sorted by confidence. Never invent IDs. Do not claim an exact match if the photo only looks generally similar. If there is no plausible match, return an empty matches array. Confidence is between 0 and 1.'
            },
            {
              role: 'user',
              content: [
                { type: 'text', text: 'Customer clue (may be blank): ' + (note || 'None') + '\nActive ShopMore catalogue: ' + JSON.stringify(compactCatalog) },
                { type: 'image_url', image_url: { url: image.dataUrl, detail: 'high' } }
              ]
            }
          ]
        })
      }
    );
    if (!visionResponse.ok) {
      const detail = (await visionResponse.text()).slice(0, 240);
      console.error('ShopMore visual search provider error:', visionResponse.status, detail);
      return json(res, 502, { error: 'We could not compare that image right now. You can send it to our team as a product request.' });
    }
    const payload = await visionResponse.json();
    const text = payload.choices?.[0]?.message?.content || '{}';
    let parsed;
    try { parsed = JSON.parse(text); } catch (_) { throw new Error('Visual search returned an invalid result. Please try again.'); }
    const byId = new Map(catalog.map(product => [String(product.id), product]));
    const matches = (Array.isArray(parsed.matches) ? parsed.matches : [])
      .map(match => {
        const product = byId.get(String(match && match.id || ''));
        const confidence = Math.max(0, Math.min(1, Number(match && match.confidence) || 0));
        if (!product || confidence < 0.42) return null;
        return {
          id: String(product.id),
          slug: String(product.slug || ''),
          title: String(product.title || ''),
          category: String(product.category || ''),
          price: Number(product.price) || 0,
          stock: Number(product.stock) || 0,
          image_url: String(product.image_url || ''),
          confidence,
          reason: String(match.reason || 'Visually similar product').slice(0, 180)
        };
      })
      .filter(Boolean)
      .sort((a, b) => b.confidence - a.confidence)
      .slice(0, 4);

    return json(res, 200, { matches, scanned: true });
  } catch (error) {
    const message = String(error && error.message || 'Visual product search failed');
    return json(res, /image|scan|choose|smaller|valid/i.test(message) ? 400 : 500, { error: message });
  }
};
