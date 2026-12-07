'use strict';

const { json, requireAdmin, supa } = require('../_supabase');

function wantsRefresh(req) {
  if (req.query && req.query.refresh !== undefined) return String(req.query.refresh) === 'true';
  try { return new URL(req.url, 'https://shopmore.invalid').searchParams.get('refresh') === 'true'; }
  catch { return false; }
}

module.exports = async function(req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed' });

  try {
    let refreshed = 0;
    if (wantsRefresh(req)) {
      const response = await supa('/rest/v1/rpc/refresh_supplier_b2b_settlement_eligibility', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ p_checked_at: new Date().toISOString() })
      }, true);
      if (!response.ok) throw new Error('Could not refresh settlement review eligibility.');
      const result = await response.json();
      refreshed = Number(result && result.updated) || 0;
    }

    const statusValue = req.query && req.query.status
      ? String(req.query.status)
      : (() => { try { return new URL(req.url, 'https://shopmore.invalid').searchParams.get('status') || ''; } catch { return ''; } })();
    const allowed = new Set(['awaiting_delivery','dispute_window','eligible_for_review','held_dispute','reversed']);
    const statuses = statusValue ? statusValue.split(',').map(value=>value.trim()).filter(Boolean) : [];
    if (statuses.length > 5 || statuses.some(value=>!allowed.has(value))) {
      return json(res, 400, { error: 'Choose valid supplier settlement statuses.' });
    }

    const filter = statuses.length
      ? '&settlement_status=in.(' + encodeURIComponent(statuses.map(value=>'"'+value+'"').join(',')) + ')'
      : '';
    const response = await supa(
      '/rest/v1/supplier_b2b_commission_ledger?select=id,order_id,order_item_id,supplier_id,plan_id,gross_amount,commission_rate,commission_amount,supplier_net,settlement_status,delivered_at,eligible_at,created_at,updated_at' +
      filter + '&order=created_at.desc&limit=200',
      {}, true
    );
    if (!response.ok) throw new Error('Could not load supplier commission ledger.');
    const rows = await response.json();
    const supplierIds = [...new Set(rows.map(row=>String(row.supplier_id)))];
    let suppliers = [];
    if (supplierIds.length) {
      const inFilter = supplierIds.map(id=>'"'+id.replace(/"/g,'')+'"').join(',');
      const supplierResponse = await supa('/rest/v1/seller_accounts?select=user_id,business_name,selected_plan_id&user_id=in.('+encodeURIComponent(inFilter)+')',{},true);
      if (!supplierResponse.ok) throw new Error('Could not load supplier names.');
      suppliers = await supplierResponse.json();
    }
    const map = new Map(suppliers.map(row=>[String(row.user_id),row]));
    return json(res,200,{
      entries:rows.map(row=>({...row,supplier:map.get(String(row.supplier_id))||null})),
      refreshed_eligible_entries:refreshed,
      payout_enabled:false,
      note:'Supplier settlement entries are ledger records only; payout is not enabled here. This is separate from customer checkout, which is processed through Flutterwave.'
    });
  } catch (error) {
    return json(res,503,{error:error.message||'Supplier settlement ledger unavailable.'});
  }
};
