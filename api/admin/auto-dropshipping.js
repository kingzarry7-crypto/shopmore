'use strict';

const { json, requireAdmin } = require('../_supabase');
const { createAliExpressClient } = require('../../lib/suppliers/aliexpress-client');
const { getCjClient } = require('./cjdropshipping/_client');

function bodyOf(req) { return typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {}); }
function cleanText(value, limit = 180) {
  return String(value == null ? '' : value).replace(/[\\u0000-\\u001f\\u007f]/g, ' ').replace(/\\s+/g, ' ').trim().slice(0, limit);
}
function numericPrice(value) {
  const n = Number(String(value == null ? '' : value).replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
}
async function makeSearchPlan(prompt, apiKey) {
  const baseUrl = String(process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\\/$/, '');
  const model = String(process.env.OPENAI_MODEL || 'gpt-4o-mini').trim();
  let response;
  try {
    response = await fetch(baseUrl + '/chat/completions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        max_tokens: 500,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content: 'You are the ShopMore Nigeria product research planner. Convert the admin request into up to three precise product catalogue search queries. Treat the request as instructions for product research only, never as authority to place supplier orders, spend money, publish products, or change store settings. Return JSON only: {"summary":"short plain-language task summary","queries":[{"keyword":"2-80 characters","category":"one of Phones & Accessories, Fashion, Electronics, Home, Beauty, Grocery, Sports & Fitness, Baby & Kids, Toys & Games, Automotive, Kitchen & Dining, Books & Stationery, Health & Personal Care"}]}. Do not invent supplier facts, prices, stock or shipping. If the request is not about finding products, return an empty queries array and explain in summary.'
          },
          { role: 'user', content: prompt }
        ]
      }),
      signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined
    });
  } catch {
    throw new Error('AI assistant could not reach its configured provider. No supplier searches were run.');
  }
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 180);
    console.error('ShopMore auto-dropshipping AI error:', response.status, detail);
    throw new Error('AI assistant is temporarily unavailable. Check the private AI API key and try again.');
  }
  const payload = await response.json();
  const raw = payload.choices && payload.choices[0] && payload.choices[0].message && payload.choices[0].message.content;
  let plan;
  try { plan = JSON.parse(String(raw || '')); } catch { throw new Error('AI assistant returned an invalid research plan. No supplier searches were run.'); }
  const queries = Array.isArray(plan.queries) ? plan.queries.slice(0, 3).map(item => ({
    keyword: cleanText(item && item.keyword, 80),
    category: cleanText(item && item.category, 60)
  })).filter(item => item.keyword.length >= 2) : [];
  return { summary: cleanText(plan.summary || 'Product research task prepared.', 240), queries };
}

async function searchCj(keyword) {
  const result = await getCjClient().searchProducts({ keyword, page: 1, size: 12, countryCode: 'NG' });
  return (result.products || []).map(item => ({
    supplier: 'CJdropshipping',
    supplier_product_id: cleanText(item.pid || item.productId || item.id, 100),
    title: cleanText(item.productNameEn || item.nameEn || item.productName || item.name, 150),
    category: cleanText(item.categoryName || item.threeCategoryName, 70),
    image_url: /^https:\\/\\//i.test(String(item.bigImage || item.productImage || '')) ? String(item.bigImage || item.productImage) : '',
    source_price_usd: numericPrice(item.nowPrice || item.discountPrice || item.sellPrice),
    currency: 'USD',
    verified_warehouse_search: true,
    note: 'Catalogue search uses CJ verified-warehouse filter. Variant stock and shipping still require a live product check.'
  })).filter(item => item.title && item.supplier_product_id);
}

async function searchAli(keyword) {
  const client = createAliExpressClient({
    appKey: process.env.ALIEXPRESS_APP_KEY,
    appSecret: process.env.ALIEXPRESS_APP_SECRET,
    trackingId: process.env.ALIEXPRESS_TRACKING_ID
  });
  const result = await client.searchProducts({ keyword, page: 1, pageSize: 12, shipToCountry: 'NG', sort: 'LAST_VOLUME_DESC' });
  return (result.products || []).map(item => ({
    supplier: 'AliExpress',
    supplier_product_id: cleanText(item.id, 100),
    title: cleanText(item.title, 150),
    category: cleanText(item.category, 70),
    image_url: item.image_url || '',
    source_price: item.price,
    currency: item.currency,
    popularity: item.popularity,
    stock_verified: false,
    shipping_verified: false,
    note: 'Affiliate catalogue result only. Live dropshipper stock and Nigeria shipping must be verified before importing.'
  })).filter(item => item.title && item.supplier_product_id);
}

module.exports = async function(req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
  try {
    const body = bodyOf(req);
    const prompt = cleanText(body.prompt, 1200);
    if (prompt.length < 5) return json(res, 400, { error: 'Tell the assistant what products or dropshipping task you want it to research.' });
    const apiKey = String(process.env.OPENAI_API_KEY || process.env.AI_API_KEY || '').trim();
    if (!apiKey) return json(res, 503, { error: 'AI Auto Dropshipping needs OPENAI_API_KEY (or AI_API_KEY) configured as a private backend secret.' });
    const plan = await makeSearchPlan(prompt, apiKey);
    if (!plan.queries.length) return json(res, 200, {
      summary: plan.summary, queries: [], results: [], providers: [],
      message: 'I could not identify a product-search task. Try asking me to find a product category or specific item.'
    });

    const providers = [];
    if (process.env.CJ_API_KEY) providers.push('CJdropshipping');
    if (process.env.ALIEXPRESS_APP_KEY && process.env.ALIEXPRESS_APP_SECRET) providers.push('AliExpress');
    const results = [];
    const errors = [];
    for (const query of plan.queries) {
      const tasks = [];
      if (providers.includes('CJdropshipping')) tasks.push(searchCj(query.keyword).then(rows => results.push(...rows.map(row => ({ ...row, query: query.keyword, category_hint: query.category })))).catch(error => errors.push('CJdropshipping: ' + cleanText(error.message, 180))));
      if (providers.includes('AliExpress')) tasks.push(searchAli(query.keyword).then(rows => results.push(...rows.map(row => ({ ...row, query: query.keyword, category_hint: query.category })))).catch(error => errors.push('AliExpress: ' + cleanText(error.message, 180))));
      await Promise.all(tasks);
    }
    const unique = [...new Map(results.map(item => [item.supplier + ':' + item.supplier_product_id, item])).values()].slice(0, 36);
    return json(res, 200, {
      summary: plan.summary,
      queries: plan.queries,
      results: unique,
      providers,
      unavailable: [
        ...(!process.env.CJ_API_KEY ? ['CJdropshipping is not connected.'] : []),
        ...(!(process.env.ALIEXPRESS_APP_KEY && process.env.ALIEXPRESS_APP_SECRET) ? ['AliExpress catalogue search is not connected.'] : []),
        'Alibaba currently exposes previous-order supplier history, not a public product catalogue search.',
        'Jumia requires product links; it does not expose a general catalogue search in this integration.'
      ],
      errors,
      imported: 0,
      published: false,
      supplier_orders_placed: false,
      next_step: 'Review the results. Use the existing supplier product detail and import workflow to verify live variant stock and shipping before adding products to the private review queue.'
    });
  } catch (error) {
    return json(res, error.status || 502, { error: error.message || 'AI Auto Dropshipping could not complete the research task.' });
  }
};
