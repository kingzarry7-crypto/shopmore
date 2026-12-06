'use strict';

const { json, requireAdmin, supa, adminEmails } = require('../_supabase');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STATUSES = new Set(['open','investigating','monitoring','resolved','closed']);
const SEVERITIES = new Set(['p0','p1','p2','p3']);
const CATEGORIES = new Set([
  'buyer_support','supplier','fulfilment','payment_verification','dispute',
  'settlement','security','data_integrity','platform','other'
]);
const UPDATABLE_FIELDS = new Set(['status','severity','assigned_admin_id','next_update_at']);

function queryValue(req, key) {
  if (req.query && req.query[key] !== undefined) return String(req.query[key] || '').trim();
  try { return new URL(req.url, 'https://shopmore.invalid').searchParams.get(key) || ''; }
  catch { return ''; }
}

function bodyOf(req) {
  if (typeof req.body === 'string') return JSON.parse(req.body);
  return req.body || {};
}

function optionalUuid(value, label) {
  const normalized = String(value || '').trim();
  if (!normalized) return null;
  if (!UUID_RE.test(normalized)) throw new Error(label + ' must be a valid UUID.');
  return normalized;
}

function optionalIsoDate(value) {
  if (value === undefined || value === null || value === '') return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new Error('Enter a valid next-update date and time.');
  return date.toISOString();
}

function getConfiguredIncidentAssignees(rows, configuredEmails = adminEmails()) {
  const allowedEmails = new Set((Array.isArray(configuredEmails) ? configuredEmails : [])
    .map(email => String(email || '').trim().toLowerCase())
    .filter(Boolean));
  const seenIds = new Set();
  const assignees = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    const id = String(row && row.user_id || '').trim();
    const email = String(row && row.email || '').trim().toLowerCase();
    if (!UUID_RE.test(id) || !email || !allowedEmails.has(email) || seenIds.has(id)) continue;
    seenIds.add(id);
    assignees.push({ id, email });
  }
  return assignees.sort((left, right) => left.email.localeCompare(right.email));
}

async function loadConfiguredIncidentAssignees() {
  const response = await supa('/rest/v1/admin_allowlist?select=user_id,email&order=email.asc', {}, true);
  if (!response.ok) {
    const error = new Error('Configured administrator list could not be loaded.');
    error.status = response.status >= 500 ? 503 : 409;
    throw error;
  }
  const rows = await response.json();
  if (!Array.isArray(rows)) throw new Error('Configured administrator list returned invalid data.');
  return getConfiguredIncidentAssignees(rows);
}

async function assertConfiguredIncidentAssignee(userId) {
  if (!userId) return;
  const assignees = await loadConfiguredIncidentAssignees();
  if (!assignees.some(assignee => assignee.id === userId)) {
    const error = new Error('Select an administrator from the current ShopMore admin allowlist.');
    error.status = 400;
    throw error;
  }
}

function getIncidentAssigneeFilter(value, currentAdminId, assignees) {
  const filter = String(value || '').trim();
  if (!filter || filter === 'all') return '';
  if (filter === 'me') {
    if (!UUID_RE.test(String(currentAdminId || ''))) {
      const error = new Error('The signed-in administrator ID is not valid.');
      error.status = 400;
      throw error;
    }
    return '&assigned_admin_id=eq.' + encodeURIComponent(currentAdminId);
  }
  if (filter === 'unassigned') return '&assigned_admin_id=is.null';
  if (!UUID_RE.test(filter) || !assignees.some(assignee => assignee.id === filter)) {
    const error = new Error('Choose an administrator from the current ShopMore allowlist.');
    error.status = 400;
    throw error;
  }
  return '&assigned_admin_id=eq.' + encodeURIComponent(filter);
}

function getIncidentCreatedAtFilter(fromValue, toValue) {
  const from = String(fromValue || '').trim();
  const to = String(toValue || '').trim();
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  const validate = (value, label) => {
    if (!value) return '';
    if (!datePattern.test(value)) {
      const error = new Error(label + ' must use YYYY-MM-DD format.');
      error.status = 400;
      throw error;
    }
    const calendarDate = new Date(value + 'T00:00:00.000Z');
    if (!Number.isFinite(calendarDate.getTime()) || calendarDate.toISOString().slice(0, 10) !== value) {
      const error = new Error(label + ' is not a valid calendar date.');
      error.status = 400;
      throw error;
    }
    return value;
  };
  const startDate = validate(from, 'Opened-from date');
  const endDate = validate(to, 'Opened-to date');
  if (!startDate && !endDate) return '';
  if (startDate && endDate && startDate > endDate) {
    const error = new Error('Opened-from date cannot be after opened-to date.');
    error.status = 400;
    throw error;
  }
  const conditions = [];
  if (startDate) {
    const startAtWAT = new Date(startDate + 'T00:00:00+01:00').toISOString();
    conditions.push('created_at.gte.' + startAtWAT);
  }
  if (endDate) {
    const nextCalendarDay = new Date(Date.parse(endDate + 'T00:00:00.000Z') + 86400000)
      .toISOString().slice(0, 10);
    const endExclusiveWAT = new Date(nextCalendarDay + 'T00:00:00+01:00').toISOString();
    conditions.push('created_at.lt.' + endExclusiveWAT);
  }
  return '&and=' + encodeURIComponent('(' + conditions.join(',') + ')');
}

function getIncidentCursorFilter(createdAtValue, idValue) {
  const createdAt = String(createdAtValue || '').trim();
  const id = String(idValue || '').trim();
  if (!createdAt && !id) return '';
  if (!createdAt || !id || !UUID_RE.test(id)) {
    const error = new Error('A valid incident page cursor is required.');
    error.status = 400;
    throw error;
  }
  const timestampPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;
  if (!timestampPattern.test(createdAt) || !Number.isFinite(Date.parse(createdAt))) {
    const error = new Error('The incident page cursor timestamp is invalid.');
    error.status = 400;
    throw error;
  }
  // Preserve the exact Postgres timestamp, including microseconds and its timezone.
  const timestamp = createdAt;
  const expression = '(created_at.lt.' + timestamp + ',and(created_at.eq.' + timestamp + ',id.lt.' + id + '))';
  return '&or=' + encodeURIComponent(expression);
}

function validErrorStatus(message) {
  return /not found/i.test(message) ? 404 : /required|valid|between|characters|cannot be reopened|unsupported|incident field|severity|category|allowlist|administrator/i.test(message) ? 400 : 409;
}

const ACTIVE_STATUSES = new Set(['open','investigating','monitoring']);

function getIncidentAttention(incident, now = Date.now()) {
  const active = ACTIVE_STATUSES.has(String(incident && incident.status || ''));
  const dueAt = Date.parse(incident && incident.next_update_at || '');
  const hasDueDate = Number.isFinite(dueAt);
  const assigned = Boolean(String(incident && incident.assigned_admin_id || '').trim());
  const overdue = active && hasDueDate && dueAt <= Number(now);
  return {
    is_active: active,
    is_overdue: overdue,
    is_unassigned: active && !assigned,
    is_critical: active && ['p0','p1'].includes(String(incident && incident.severity || '').toLowerCase())
  };
}

function getIncidentActiveAgeBuckets(incidents, now = new Date()) {
  const buckets = [
    { key: 'under_1_day', label: 'Under 1 day', count: 0 },
    { key: '1_to_3_days', label: '1–3 days', count: 0 },
    { key: '3_to_7_days', label: '3–7 days', count: 0 },
    { key: '7_to_30_days', label: '7–30 days', count: 0 },
    { key: 'over_30_days', label: 'Over 30 days', count: 0 }
  ];
  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  for (const incident of Array.isArray(incidents) ? incidents : []) {
    if (!getIncidentAttention(incident, nowMs).is_active) continue;
    const createdAt = Date.parse(incident && incident.created_at || '');
    if (!Number.isFinite(createdAt) || createdAt > nowMs) continue;
    const ageDays = (nowMs - createdAt) / 86400000;
    const bucket = ageDays < 1 ? buckets[0] : ageDays < 3 ? buckets[1] : ageDays < 7 ? buckets[2] : ageDays < 30 ? buckets[3] : buckets[4];
    bucket.count += 1;
  }
  return buckets;
}

function getIncidentUpdateFreshnessBuckets(incidents, now = new Date()) {
  const buckets = [
    { key: 'under_1_day', label: 'Updated within 1 day', count: 0 },
    { key: '1_to_3_days', label: 'No update for 1–3 days', count: 0 },
    { key: '3_to_7_days', label: 'No update for 3–7 days', count: 0 },
    { key: 'over_7_days', label: 'No update for over 7 days', count: 0 },
    { key: 'unknown_or_future', label: 'Unknown / future update time', count: 0 }
  ];
  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  for (const incident of Array.isArray(incidents) ? incidents : []) {
    if (!getIncidentAttention(incident, nowMs).is_active) continue;
    const updatedAt = Date.parse(incident && incident.updated_at || '');
    if (!Number.isFinite(updatedAt) || updatedAt > nowMs) {
      buckets[4].count += 1;
      continue;
    }
    const ageDays = (nowMs - updatedAt) / 86400000;
    const bucket = ageDays < 1 ? buckets[0] : ageDays < 3 ? buckets[1] : ageDays < 7 ? buckets[2] : buckets[3];
    bucket.count += 1;
  }
  return buckets;
}

function getIncidentCompletionSummary(incidents, now = new Date()) {
  const buckets = [
    { key: 'under_1_day', label: 'Under 1 day', count: 0 },
    { key: '1_to_3_days', label: '1–3 days', count: 0 },
    { key: '3_to_7_days', label: '3–7 days', count: 0 },
    { key: '7_to_30_days', label: '7–30 days', count: 0 },
    { key: 'over_30_days', label: 'Over 30 days', count: 0 },
    { key: 'unknown', label: 'Unknown completion time', count: 0 }
  ];
  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  const durations = [];
  for (const incident of Array.isArray(incidents) ? incidents : []) {
    const status = String(incident && incident.status || '');
    if (!['resolved','closed'].includes(status)) continue;
    const createdAt = Date.parse(incident && incident.created_at || '');
    const preferredEnd = status === 'resolved'
      ? incident && incident.resolved_at
      : incident && (incident.resolved_at || incident.closed_at);
    const completedAt = Date.parse(preferredEnd || '');
    if (!Number.isFinite(createdAt) || !Number.isFinite(completedAt) || createdAt > completedAt || completedAt > nowMs) {
      buckets[5].count += 1;
      continue;
    }
    const hours = (completedAt - createdAt) / 3600000;
    durations.push(hours);
    const days = hours / 24;
    const bucket = days < 1 ? buckets[0] : days < 3 ? buckets[1] : days < 7 ? buckets[2] : days < 30 ? buckets[3] : buckets[4];
    bucket.count += 1;
  }
  durations.sort((left, right) => left - right);
  const mid = Math.floor(durations.length / 2);
  const median = durations.length
    ? (durations.length % 2 ? durations[mid] : (durations[mid - 1] + durations[mid]) / 2)
    : null;
  return {
    completed_incidents: durations.length,
    average_resolution_hours: durations.length
      ? Number((durations.reduce((total, value) => total + value, 0) / durations.length).toFixed(2))
      : null,
    median_resolution_hours: median === null ? null : Number(median.toFixed(2)),
    unknown_completion_time: buckets[5].count,
    buckets
  };
}

function getIncidentAttentionSummary(incidents, now = Date.now()) {
  return incidents.reduce((summary, incident) => {
    const attention = getIncidentAttention(incident, now);
    if (attention.is_active) summary.active += 1;
    if (attention.is_overdue) summary.overdue += 1;
    if (attention.is_unassigned) summary.unassigned += 1;
    if (attention.is_critical) summary.critical += 1;
    return summary;
  }, { active: 0, overdue: 0, unassigned: 0, critical: 0 });
}


const INCIDENT_ANALYTICS_PAGE_SIZE = 500;
const INCIDENT_ANALYTICS_MAX_RECORDS = 5000;
const INCIDENT_EXPORT_PAGE_SIZE = 500;
const INCIDENT_EXPORT_MAX_RECORDS = 5000;

function getIncidentWeekStartWAT(value) {
  const timestamp = value instanceof Date ? value.getTime() : Date.parse(value);
  if (!Number.isFinite(timestamp)) return '';
  // Nigeria uses WAT (UTC+1) year-round; shift the instant before reading its UTC calendar date.
  const wat = new Date(timestamp + 60 * 60 * 1000);
  const dateKey = [
    wat.getUTCFullYear(),
    String(wat.getUTCMonth() + 1).padStart(2, '0'),
    String(wat.getUTCDate()).padStart(2, '0')
  ].join('-');
  const date = new Date(dateKey + 'T00:00:00.000Z');
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}

function getIncidentAnalyticsSummary(incidents, now = new Date(), truncated = false, assignees = []) {
  const rows = Array.isArray(incidents) ? incidents : [];
  const statusCounts = Object.fromEntries(Array.from(STATUSES, value => [value, 0]));
  const severityCounts = Object.fromEntries(Array.from(SEVERITIES, value => [value, 0]));
  const categoryCounts = Object.fromEntries(Array.from(CATEGORIES, value => [value, 0]));
  const workloadById = new Map();
  const workloadByEmail = new Map();
  for (const assignee of Array.isArray(assignees) ? assignees : []) {
    const id = String(assignee && assignee.id || '').trim();
    const email = String(assignee && assignee.email || '').trim().toLowerCase();
    if (!UUID_RE.test(id) || !email || workloadById.has(id)) continue;
    const workload = { email, active: 0, overdue: 0, critical: 0 };
    workloadById.set(id, workload);
    workloadByEmail.set(email, workload);
  }
  for (const incident of rows) {
    if (Object.prototype.hasOwnProperty.call(statusCounts, incident.status)) statusCounts[incident.status] += 1;
    if (Object.prototype.hasOwnProperty.call(severityCounts, incident.severity)) severityCounts[incident.severity] += 1;
    if (Object.prototype.hasOwnProperty.call(categoryCounts, incident.category)) categoryCounts[incident.category] += 1;
    const assigneeId = String(incident && incident.assigned_admin_id || '').trim();
    const workload = workloadById.get(assigneeId);
    if (workload) {
      const attention = getIncidentAttention(incident, now.getTime());
      if (attention.is_active) workload.active += 1;
      if (attention.is_overdue) workload.overdue += 1;
      if (attention.is_critical) workload.critical += 1;
    }
  }
  const assigneeWorkload = Array.from(workloadByEmail.values())
    .sort((left, right) => right.active - left.active || right.overdue - left.overdue || left.email.localeCompare(right.email));

  const currentWeekStart = getIncidentWeekStartWAT(now);
  const currentWeek = new Date(currentWeekStart + 'T00:00:00.000Z');
  const trend = [];
  const trendCounts = new Map();
  for (let offset = 7; offset >= 0; offset -= 1) {
    const week = new Date(currentWeek);
    week.setUTCDate(week.getUTCDate() - (offset * 7));
    const key = week.toISOString().slice(0, 10);
    trend.push({ week_start: key, count: 0 });
    trendCounts.set(key, trend.length - 1);
  }
  for (const incident of rows) {
    const key = getIncidentWeekStartWAT(incident.created_at);
    const index = trendCounts.get(key);
    if (index !== undefined) trend[index].count += 1;
  }

  const activeAgeBuckets = getIncidentActiveAgeBuckets(rows, now);
  const updateFreshnessBuckets = getIncidentUpdateFreshnessBuckets(rows, now);
  const completionSummary = getIncidentCompletionSummary(rows, now);
  const attention = getIncidentAttentionSummary(rows, now.getTime());
  let unassignedActive = 0;
  for (const incident of rows) {
    if (!String(incident && incident.assigned_admin_id || '').trim() && getIncidentAttention(incident, now.getTime()).is_active) {
      unassignedActive += 1;
    }
  }
  const configuredAdminCount = assigneeWorkload.length;
  const activeAdminCount = assigneeWorkload.filter(item => item.active > 0).length;
  const activeWorkloadTotal = assigneeWorkload.reduce((total, item) => total + item.active, 0);
  const busiestAdmin = assigneeWorkload[0] || null;
  const workloadDistribution = {
    configured_admins: configuredAdminCount,
    admins_with_active: activeAdminCount,
    average_active_per_admin: configuredAdminCount ? Number((activeWorkloadTotal / configuredAdminCount).toFixed(2)) : 0,
    max_active: busiestAdmin ? busiestAdmin.active : 0,
    busiest_admin_email: busiestAdmin && busiestAdmin.active > 0 ? busiestAdmin.email : null,
    unassigned_active: unassignedActive
  };
  return {
    generated_at: now.toISOString(),
    records_analyzed: rows.length,
    truncated: Boolean(truncated),
    complete: !truncated,
    metrics: {
      total: rows.length,
      active: attention.active,
      overdue: attention.overdue,
      unassigned: attention.unassigned,
      critical: attention.critical
    },
    status_counts: statusCounts,
    severity_counts: severityCounts,
    category_counts: categoryCounts,
    assignee_workload: assigneeWorkload,
    workload_distribution: workloadDistribution,
    active_age_buckets: activeAgeBuckets,
    update_freshness_buckets: updateFreshnessBuckets,
    completion_summary: completionSummary,
    weekly_trend: trend
  };
}

function getIncidentCountRangeTotal(response) {
  const header = response && response.headers && response.headers.get('content-range');
  if (!header || typeof header !== 'string') return null;
  const totalValue = header.slice(header.lastIndexOf('/') + 1).trim();
  if (!/^\d+$/.test(totalValue)) return null;
  const total = Number(totalValue);
  return Number.isSafeInteger(total) ? total : null;
}

async function loadIncidentAnalytics(baseFilters, now, assignees = []) {
  const incidents = [];
  let cursorFilter = '';
  let truncated = false;
  let matchingTotal = null;
  while (incidents.length < INCIDENT_ANALYTICS_MAX_RECORDS) {
    const remaining = INCIDENT_ANALYTICS_MAX_RECORDS - incidents.length;
    const pageLimit = Math.min(INCIDENT_ANALYTICS_PAGE_SIZE + 1, remaining + 1);
    const response = await supa(
      '/rest/v1/supplier_b2b_incidents?select=id,created_at,updated_at,resolved_at,closed_at,status,severity,category,assigned_admin_id,next_update_at&order=created_at.desc,id.desc&limit=' +
        pageLimit + baseFilters + cursorFilter,
      { headers: { Prefer: 'count=exact' } }, true
    );
    if (!response.ok) throw new Error('B2B incident analytics could not be loaded.');
    if (matchingTotal === null) matchingTotal = getIncidentCountRangeTotal(response);
    const fetched = await response.json();
    if (!Array.isArray(fetched)) throw new Error('B2B incident analytics returned invalid data.');
    const page = fetched.slice(0, Math.min(INCIDENT_ANALYTICS_PAGE_SIZE, remaining));
    incidents.push(...page);
    const hasMoreFromPage = fetched.length > page.length;
    const hasMoreFromCount = matchingTotal !== null && incidents.length < matchingTotal;
    const hasMore = hasMoreFromPage || hasMoreFromCount;
    if (incidents.length >= INCIDENT_ANALYTICS_MAX_RECORDS) {
      truncated = hasMore;
      break;
    }
    if (!hasMore || !page.length) {
      truncated = matchingTotal !== null && incidents.length < matchingTotal;
      break;
    }
    const last = page[page.length - 1];
    cursorFilter = getIncidentCursorFilter(last.created_at, last.id);
  }
  return { ...getIncidentAnalyticsSummary(incidents, now, truncated, assignees), total_matching: matchingTotal };
}


async function loadIncidentRegisterExport(baseFilters, now) {
  const incidents = [];
  let cursorFilter = '';
  let truncated = false;
  let matchingTotal = null;
  while (incidents.length < INCIDENT_EXPORT_MAX_RECORDS) {
    const remaining = INCIDENT_EXPORT_MAX_RECORDS - incidents.length;
    const pageLimit = Math.min(INCIDENT_EXPORT_PAGE_SIZE + 1, remaining + 1);
    const response = await supa(
      '/rest/v1/supplier_b2b_incidents?select=id,title,category,severity,status,assigned_admin_id,next_update_at,related_order_id,related_supplier_id,created_at,updated_at&order=created_at.desc,id.desc&limit=' +
        pageLimit + baseFilters + cursorFilter,
      { headers: { Prefer: 'count=exact' } }, true
    );
    if (!response.ok) throw new Error('B2B incident export could not be loaded.');
    if (matchingTotal === null) matchingTotal = getIncidentCountRangeTotal(response);
    const fetched = await response.json();
    if (!Array.isArray(fetched)) throw new Error('B2B incident export returned invalid data.');
    const page = fetched.slice(0, Math.min(INCIDENT_EXPORT_PAGE_SIZE, remaining));
    for (const incident of page) {
      incidents.push({
        id: incident.id,
        title: incident.title,
        category: incident.category,
        severity: incident.severity,
        status: incident.status,
        assigned_admin_id: incident.assigned_admin_id,
        next_update_at: incident.next_update_at,
        related_order_id: incident.related_order_id,
        related_supplier_id: incident.related_supplier_id,
        created_at: incident.created_at,
        updated_at: incident.updated_at,
        attention: getIncidentAttention(incident, now.getTime())
      });
    }
    const hasMoreFromPage = fetched.length > page.length;
    const hasMoreFromCount = matchingTotal !== null && incidents.length < matchingTotal;
    const hasMore = hasMoreFromPage || hasMoreFromCount;
    if (incidents.length >= INCIDENT_EXPORT_MAX_RECORDS) {
      truncated = hasMore;
      break;
    }
    if (!hasMore || !page.length) {
      truncated = matchingTotal !== null && incidents.length < matchingTotal;
      break;
    }
    const last = page[page.length - 1];
    cursorFilter = getIncidentCursorFilter(last.created_at, last.id);
  }
  return {
    generated_at: now.toISOString(),
    incidents,
    records_exported: incidents.length,
    total_matching: matchingTotal,
    truncated,
    complete: !truncated
  };
}

module.exports = async function(req, res) {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  try {
    if (req.method === 'GET') {
      const incidentId = queryValue(req, 'id');
      if (incidentId) {
        if (!UUID_RE.test(incidentId)) return json(res, 400, { error: 'A valid incident ID is required.' });
        const response = await supa(
          '/rest/v1/supplier_b2b_incidents?select=*&id=eq.' + encodeURIComponent(incidentId) + '&limit=1',
          {}, true
        );
        if (!response.ok) throw new Error('B2B incident could not be loaded.');
        const incident = (await response.json())[0];
        if (!incident) return json(res, 404, { error: 'B2B incident was not found.' });
        const eventCursorFilter = getIncidentCursorFilter(
          queryValue(req, 'before_created_at'),
          queryValue(req, 'before_id')
        );
        const eventsResponse = await supa(
          '/rest/v1/supplier_b2b_incident_events?select=id,incident_id,actor_user_id,event_type,from_status,to_status,note,metadata,created_at&incident_id=eq.' +
            encodeURIComponent(incidentId) + '&order=created_at.desc,id.desc&limit=101' + eventCursorFilter,
          {}, true
        );
        if (!eventsResponse.ok) throw new Error('B2B incident history could not be loaded.');
        const fetchedEvents = await eventsResponse.json();
        if (!Array.isArray(fetchedEvents)) throw new Error('B2B incident history returned invalid data.');
        const events = fetchedEvents.slice(0, 100);
        const hasMoreEvents = fetchedEvents.length > 100;
        const nextEventCursor = hasMoreEvents && events.length
          ? { created_at: events[events.length - 1].created_at, id: events[events.length - 1].id }
          : null;
        return json(res, 200, {
          incident,
          events,
          has_more: hasMoreEvents,
          next_cursor: nextEventCursor,
          page_size: 100,
          money_actions_enabled: false
        });
      }

      const assignees = await loadConfiguredIncidentAssignees();
      const status = queryValue(req, 'status');
      const severity = queryValue(req, 'severity');
      const category = queryValue(req, 'category');
      const overdueOnly = queryValue(req, 'overdue_only') === 'true';
      const assignedFilter = getIncidentAssigneeFilter(queryValue(req, 'assigned_to'), admin.user.id, assignees);
      const createdAtFilter = getIncidentCreatedAtFilter(
        queryValue(req, 'opened_from'),
        queryValue(req, 'opened_to')
      );
      const cursorFilter = getIncidentCursorFilter(
        queryValue(req, 'before_created_at'),
        queryValue(req, 'before_id')
      );
      const now = new Date();
      if (status && status !== 'all' && !STATUSES.has(status)) {
        return json(res, 400, { error: 'Choose a valid incident status.' });
      }
      if (severity && severity !== 'all' && !SEVERITIES.has(severity)) {
        return json(res, 400, { error: 'Choose a valid incident severity.' });
      }
      if (category && category !== 'all' && !CATEGORIES.has(category)) {
        return json(res, 400, { error: 'Choose a valid incident category.' });
      }
      if (overdueOnly && status && status !== 'all' && !ACTIVE_STATUSES.has(status)) {
        return json(res, 400, { error: 'Overdue follow-ups only apply to active incidents.' });
      }

      const statusFilter = overdueOnly
        ? '&status=in.' + encodeURIComponent('("open","investigating","monitoring")')
        : (status && status !== 'all' ? '&status=eq.' + encodeURIComponent(status) : '');
      const severityFilter = severity && severity !== 'all' ? '&severity=eq.' + encodeURIComponent(severity) : '';
      const categoryFilter = category && category !== 'all' ? '&category=eq.' + encodeURIComponent(category) : '';
      const overdueFilter = overdueOnly ? '&next_update_at=lte.' + encodeURIComponent(now.toISOString()) : '';
      if (queryValue(req, 'export') === 'true') {
        const exported = await loadIncidentRegisterExport(
          statusFilter + severityFilter + categoryFilter + overdueFilter + assignedFilter + createdAtFilter,
          now
        );
        return json(res, 200, {
          ...exported,
          money_actions_enabled: false,
          note: exported.truncated
            ? 'Partial export: the first 5,000 matching incidents were included. Narrow the filters to export the full result.'
            : 'Complete export for all incidents matching the active filters.'
        });
      }

      if (queryValue(req, 'summary') === 'true') {
        const analytics = await loadIncidentAnalytics(
          statusFilter + severityFilter + categoryFilter + overdueFilter + assignedFilter + createdAtFilter,
          now,
          assignees
        );
        return json(res, 200, {
          analytics,
          money_actions_enabled: false,
          note: analytics.truncated
            ? 'Partial report: at least 5,000 matching incidents exist. Narrow the filters before relying on these counts.'
            : 'Complete report for all incidents matching the active filters.'
        });
      }

      const response = await supa(
        '/rest/v1/supplier_b2b_incidents?select=*&order=created_at.desc,id.desc&limit=101' +
          statusFilter + severityFilter + categoryFilter + overdueFilter + assignedFilter + createdAtFilter + cursorFilter,
        {}, true
      );
      if (!response.ok) throw new Error('B2B incident register could not be loaded.');
      const fetched = await response.json();
      if (!Array.isArray(fetched)) throw new Error('B2B incident register returned invalid data.');
      const incidents = fetched.slice(0, 100);
      const hasMore = fetched.length > 100;
      const nextCursor = hasMore && incidents.length
        ? { created_at: incidents[incidents.length - 1].created_at, id: incidents[incidents.length - 1].id }
        : null;
      if (!incidents.length) {
        return json(res, 200, {
          incidents: [], events: [], assignees, has_more: false, next_cursor: null, page_size: 100,
          money_actions_enabled: false, generated_at: now.toISOString(),
          attention_summary: { active: 0, overdue: 0, unassigned: 0, critical: 0 }
        });
      }

      const monitoredIncidents = incidents.map(incident => ({
        ...incident,
        attention: getIncidentAttention(incident, now.getTime())
      }));
      return json(res, 200, {
        incidents: monitoredIncidents,
        events: [],
        assignees,
        has_more: hasMore,
        next_cursor: nextCursor,
        page_size: 100,
        generated_at: now.toISOString(),
        attention_summary: getIncidentAttentionSummary(incidents, now.getTime()),
        money_actions_enabled: false,
        note: overdueOnly
          ? 'Showing active incidents whose explicitly scheduled next update is due or overdue.'
          : 'Admin-only B2B incident tracking. Results use a stable creation-time cursor; follow-up metrics describe only the visible page.'
      });
    }

    if (req.method === 'POST') {
      const body = bodyOf(req);
      const title = String(body.title || '').trim();
      const description = String(body.description || '').trim();
      const severity = String(body.severity || 'p2').trim();
      const category = String(body.category || 'other').trim();
      const relatedOrderId = optionalUuid(body.related_order_id, 'Related order ID');
      const relatedSupplierId = optionalUuid(body.related_supplier_id, 'Related supplier ID');
      const assignedAdminId = optionalUuid(body.assigned_admin_id, 'Assigned administrator ID');
      await assertConfiguredIncidentAssignee(assignedAdminId);
      const nextUpdateAt = optionalIsoDate(body.next_update_at);

      if (title.length < 5 || title.length > 180) return json(res, 400, { error: 'Incident title must contain 5 to 180 characters.' });
      if (description.length < 10 || description.length > 4000) return json(res, 400, { error: 'Incident summary must contain 10 to 4,000 characters.' });
      if (!SEVERITIES.has(severity)) return json(res, 400, { error: 'Choose a valid incident severity.' });
      if (!CATEGORIES.has(category)) return json(res, 400, { error: 'Choose a valid incident category.' });

      const response = await supa('/rest/v1/rpc/create_supplier_b2b_incident', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          p_admin_id: admin.user.id,
          p_title: title,
          p_description: description,
          p_severity: severity,
          p_category: category,
          p_related_order_id: relatedOrderId,
          p_related_supplier_id: relatedSupplierId,
          p_assigned_admin_id: assignedAdminId,
          p_next_update_at: nextUpdateAt
        })
      }, true);
      if (!response.ok) {
        const detail = (await response.text()).slice(0, 500);
        return json(res, validErrorStatus(detail), { error: detail || 'B2B incident could not be created.' });
      }
      return json(res, 201, {
        incident: await response.json(),
        money_actions_enabled: false
      });
    }

    if (req.method === 'PATCH') {
      const body = bodyOf(req);
      const incidentId = String(body.incident_id || '').trim();
      const note = String(body.note || '').trim();
      if (!UUID_RE.test(incidentId)) return json(res, 400, { error: 'A valid incident ID is required.' });
      if (note.length < 5 || note.length > 2000) return json(res, 400, { error: 'Enter an update note between 5 and 2,000 characters.' });
      if (!body.changes || typeof body.changes !== 'object' || Array.isArray(body.changes)) {
        return json(res, 400, { error: 'Provide incident changes to save.' });
      }
      const changes = {};
      for (const [key, value] of Object.entries(body.changes)) {
        if (!UPDATABLE_FIELDS.has(key)) return json(res, 400, { error: 'Unsupported incident field: ' + key });
        if (key === 'status' && !STATUSES.has(String(value))) return json(res, 400, { error: 'Choose a valid incident status.' });
        if (key === 'severity' && !SEVERITIES.has(String(value))) return json(res, 400, { error: 'Choose a valid incident severity.' });
        if (key === 'assigned_admin_id') changes[key] = optionalUuid(value, 'Assigned administrator ID');
        else if (key === 'next_update_at') changes[key] = optionalIsoDate(value);
        else changes[key] = value;
      }
      if (!Object.keys(changes).length) return json(res, 400, { error: 'Select at least one field to update.' });
      if (Object.prototype.hasOwnProperty.call(changes, 'assigned_admin_id')) {
        await assertConfiguredIncidentAssignee(changes.assigned_admin_id);
      }

      const response = await supa('/rest/v1/rpc/update_supplier_b2b_incident', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          p_admin_id: admin.user.id,
          p_incident_id: incidentId,
          p_changes: changes,
          p_note: note
        })
      }, true);
      if (!response.ok) {
        const detail = (await response.text()).slice(0, 500);
        return json(res, validErrorStatus(detail), { error: detail || 'B2B incident could not be updated.' });
      }
      return json(res, 200, {
        incident: await response.json(),
        money_actions_enabled: false
      });
    }

    return json(res, 405, { error: 'Method not allowed' });
  } catch (error) {
    return json(res, Number.isInteger(error.status) ? error.status : 400, { error: error.message || 'B2B incident request failed.' });
  }
};

module.exports.getConfiguredIncidentAssignees = getConfiguredIncidentAssignees;
module.exports.getIncidentAssigneeFilter = getIncidentAssigneeFilter;
module.exports.getIncidentCursorFilter = getIncidentCursorFilter;
module.exports.getIncidentCreatedAtFilter = getIncidentCreatedAtFilter;
module.exports.getIncidentAttention = getIncidentAttention;
module.exports.getIncidentAttentionSummary = getIncidentAttentionSummary;
module.exports.getIncidentAnalyticsSummary = getIncidentAnalyticsSummary;
module.exports.getIncidentCountRangeTotal = getIncidentCountRangeTotal;
module.exports.getIncidentWeekStartWAT = getIncidentWeekStartWAT;
