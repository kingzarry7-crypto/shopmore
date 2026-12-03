'use strict';

const { json, requireAdmin } = require('../../_supabase');
const { getAlibabaBuyerClient } = require('./_client');

module.exports = async function(req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const result = await getAlibabaBuyerClient().getPreviouslyOrderedProducts({
      sellerAccountId: body.seller_account_id,
      pageIndex: body.page == null ? 0 : body.page,
      pageSize: body.page_size == null ? 10 : Math.min(Number(body.page_size), 50),
      dateStart: body.date_start == null ? 0 : body.date_start,
      dateEnd: body.date_end == null ? Date.now() : body.date_end
    });
    return json(res, 200, {
      supplier: 'alibaba',
      results: result.products,
      page: result.current_page,
      page_size: result.page_size,
      total_order_count: result.total_order_count,
      history_only: true,
      import_enabled: false
    });
  } catch (error) {
    return json(res, 502, { error: error.message || 'Could not load Alibaba supplier product history.' });
  }
};
