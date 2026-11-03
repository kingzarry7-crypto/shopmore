function startOfUtcDay(date) {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

function startOfUtcWeek(date) {
  const day = new Date(startOfUtcDay(date)).getUTCDay();
  return startOfUtcDay(date) - ((day + 6) % 7) * 86400000;
}

function startOfUtcMonth(date) {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1);
}

function summarizeAdminData(orders = [], products = [], now = new Date()) {
  const validOrders = Array.isArray(orders) ? orders : [];
  const validProducts = Array.isArray(products) ? products : [];
  const paid = validOrders.filter(order => order.payment_status === 'paid');
  const pending = validOrders.filter(order => order.payment_status === 'pending');
  const paidRevenue = paid.reduce((sum, order) => sum + Number(order.total || 0), 0);
  const sumSince = start => paid.reduce((sum, order) => {
    const created = Date.parse(order.created_at || '');
    return Number.isFinite(created) && created >= start ? sum + Number(order.total || 0) : sum;
  }, 0);
  const sold = new Map();
  for (const order of paid) {
    for (const item of Array.isArray(order.order_items) ? order.order_items : []) {
      const title = String(item.title || 'Product');
      const entry = sold.get(title) || { title, quantity: 0, revenue: 0 };
      const quantity = Math.max(0, Number(item.quantity) || 0);
      entry.quantity += quantity;
      entry.revenue += quantity * (Number(item.price) || 0);
      sold.set(title, entry);
    }
  }
  const stockAlerts = validProducts
    .filter(product => product.active !== false && Number(product.stock ?? 0) <= Number(product.low_stock_threshold ?? 5))
    .map(product => ({ id: product.id, title: product.title, stock: Number(product.stock ?? 0), lowStockThreshold: Number(product.low_stock_threshold ?? 5) }))
    .sort((a, b) => a.stock - b.stock || String(a.title).localeCompare(String(b.title)));
  return {
    paidRevenue,
    pendingPaymentCount: pending.length,
    pendingPaymentValue: pending.reduce((sum, order) => sum + Number(order.total || 0), 0),
    unpaidCount: validOrders.filter(order => !['paid', 'refunded'].includes(order.payment_status)).length,
    sales: {
      today: sumSince(startOfUtcDay(now)),
      week: sumSince(startOfUtcWeek(now)),
      month: sumSince(startOfUtcMonth(now))
    },
    bestSellers: [...sold.values()].sort((a, b) => b.quantity - a.quantity || b.revenue - a.revenue).slice(0, 5),
    stockAlerts,
    pendingManualTransfers: pending.filter(order =>
      ['opay', 'palmpay'].includes(String(order.payment_provider || '').toLowerCase()) &&
      String(order.payment_reference || '').trim() && order.payment_submitted_at
    ).length
  };
}

function filterAdminOrders(orders = [], filters = {}) {
  const search = String(filters.search || '').trim().toLowerCase();
  const paymentStatus = String(filters.paymentStatus || '').trim().toLowerCase();
  const fulfilmentStatus = String(filters.fulfilmentStatus || '').trim().toLowerCase();
  const from = filters.from ? Date.parse(filters.from + 'T00:00:00.000Z') : null;
  const to = filters.to ? Date.parse(filters.to + 'T23:59:59.999Z') : null;
  return (Array.isArray(orders) ? orders : []).filter(order => {
    if (search) {
      const haystack = [order.id, order.first_name, order.last_name, order.email, order.phone]
        .map(value => String(value || '').toLowerCase()).join(' ');
      if (!haystack.includes(search)) return false;
    }
    if (paymentStatus && String(order.payment_status || '').toLowerCase() !== paymentStatus) return false;
    if (fulfilmentStatus && String(order.status || '').toLowerCase() !== fulfilmentStatus) return false;
    const created = Date.parse(order.created_at || '');
    if (from !== null && (!Number.isFinite(from) || !Number.isFinite(created) || created < from)) return false;
    if (to !== null && (!Number.isFinite(to) || !Number.isFinite(created) || created > to)) return false;
    return true;
  });
}

module.exports = { summarizeAdminData, filterAdminOrders };
