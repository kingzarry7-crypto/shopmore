'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const migration = read('supabase/migrations/20261206141327_supplier_b2b_incident_register.sql');
const api = read('api/admin/b2b-incidents.js');
const server = read('server.js');
const admin = read('admin.html');
const packageJson = JSON.parse(read('package.json'));
const incidentApi = require('../api/admin/b2b-incidents');

test('incident assignees are limited to valid accounts on the configured administrator allowlist', () => {
  const allowed = '11111111-1111-4111-8111-111111111111';
  const other = '22222222-2222-4222-8222-222222222222';
  const result = incidentApi.getConfiguredIncidentAssignees([
    { user_id: allowed, email: 'Owner@Example.com' },
    { user_id: other, email: 'staff@example.com' },
    { user_id: 'not-a-uuid', email: 'owner@example.com' },
    { user_id: allowed, email: 'owner@example.com' }
  ], [' owner@example.com ']);
  assert.deepEqual(result, [{ id: allowed, email: 'owner@example.com' }]);
});

test('incident assignment queue filters scope to self, unassigned or an authorized administrator', () => {
  const ownId = '11111111-1111-4111-8111-111111111111';
  const otherId = '22222222-2222-4222-8222-222222222222';
  const assignees = [{ id: otherId, email: 'admin@example.com' }];
  assert.equal(incidentApi.getIncidentAssigneeFilter('all', ownId, assignees), '');
  assert.equal(incidentApi.getIncidentAssigneeFilter('me', ownId, assignees), '&assigned_admin_id=eq.' + ownId);
  assert.equal(incidentApi.getIncidentAssigneeFilter('unassigned', ownId, assignees), '&assigned_admin_id=is.null');
  assert.equal(incidentApi.getIncidentAssigneeFilter(otherId, ownId, assignees), '&assigned_admin_id=eq.' + otherId);
  assert.throws(() => incidentApi.getIncidentAssigneeFilter('33333333-3333-4333-8333-333333333333', ownId, assignees), /current ShopMore allowlist/);
  assert.throws(() => incidentApi.getIncidentAssigneeFilter('me', 'invalid-id', assignees), /administrator ID is not valid/);
});

test('incident cursor filters are validated and safely encoded for stable creation-time pagination', () => {
  const id = '11111111-1111-4111-8111-111111111111';
  const filter = incidentApi.getIncidentCursorFilter('2026-12-01T10:00:00Z', id);
  assert.equal(
    decodeURIComponent(filter.slice('&or='.length)),
    '(created_at.lt.2026-12-01T10:00:00Z,and(created_at.eq.2026-12-01T10:00:00Z,id.lt.' + id + '))'
  );
  assert.equal(incidentApi.getIncidentCursorFilter('', ''), '');
  const precise = incidentApi.getIncidentCursorFilter('2026-12-01T10:00:00.123456+00:00', id);
  assert.match(decodeURIComponent(precise), /2026-12-01T10:00:00\.123456\+00:00/);
  assert.throws(() => incidentApi.getIncidentCursorFilter('2026-12-01T10:00:00Z', ''), /valid incident page cursor/);
  assert.throws(() => incidentApi.getIncidentCursorFilter('not-a-date', id), /timestamp is invalid/);
  assert.throws(() => incidentApi.getIncidentCursorFilter('2026-12-01T10:00:00Z', 'bad-id'), /valid incident page cursor/);
});

test('incident queue pages use an immutable creation-time cursor and expose next-page metadata', () => {
  assert.match(api, /before_created_at/);
  assert.match(api, /before_id/);
  assert.match(api, /order=created_at.desc,id.desc&limit=101/);
  assert.ok(api.includes('next_cursor: nextCursor'));
  assert.ok(api.includes('page_size: 100'));
  assert.match(admin, /b2b-incident-pagination/);
  assert.match(admin, /Older incidents/);
  assert.match(admin, /Newer incidents/);
  assert.match(admin, /resetB2bIncidentPagination/);
  assert.match(admin, /before_created_at/);
  assert.match(admin, /Active on this page/);
  assert.doesNotMatch(api, /offset=/);
});

test('single-incident audit history uses strict stable cursor pagination and explicit page metadata', () => {
  assert.match(api, /before_created_at/);
  assert.match(api, /before_id/);
  assert.ok(api.includes("order=created_at.desc,id.desc&limit=101"));
  assert.ok(api.includes('has_more: hasMoreEvents'));
  assert.ok(api.includes('next_cursor: nextEventCursor'));
  assert.ok(api.includes('page_size: 100'));
  assert.ok(!api.includes("order=created_at.desc&limit=200"));
  assert.ok(!api.includes("order=created_at.desc&limit=500"));
  assert.match(admin, /b2bIncidentHistoryMarkup/);
  assert.match(admin, /data-b2b-incident-history-load/);
  assert.match(admin, /Load older history/);
  assert.match(admin, /b2bIncidentState\.history/);
});

test('incident tables are restricted to the service role and keep a separate event history', () => {
  assert.match(migration, /create table if not exists public\.supplier_b2b_incidents/i);
  assert.match(migration, /create table if not exists public\.supplier_b2b_incident_events/i);
  assert.match(migration, /enable row level security/i);
  assert.match(migration, /revoke all on public\.supplier_b2b_incidents, public\.supplier_b2b_incident_events\s+from public, anon, authenticated/i);
  assert.match(migration, /grant all on public\.supplier_b2b_incidents, public\.supplier_b2b_incident_events\s+to service_role/i);
  assert.match(migration, /event_type text not null/i);
  assert.match(migration, /incident_id, created_at desc/i);
});

test('incident creation and updates write administrator-attributed audit events', () => {
  assert.match(migration, /create or replace function public\.create_supplier_b2b_incident/i);
  assert.match(migration, /create or replace function public\.update_supplier_b2b_incident/i);
  assert.match(migration, /v_incident\.id,p_admin_id,'opened'/i);
  assert.match(migration, /v_incident\.id,p_admin_id,'case_updated'/i);
  assert.match(migration, /for update;/i);
  assert.match(migration, /jsonb_build_object\('before',v_before,'after',v_after\)/i);
  assert.match(migration, /closed incident cannot be reopened/i);
});

test('incident API requires an authenticated admin and only accepts the incident field allowlist', () => {
  assert.match(api, /requireAdmin\(req,\s*res\)/);
  assert.match(api, /req\.method === 'GET'/);
  assert.match(api, /req\.method === 'POST'/);
  assert.match(api, /req\.method === 'PATCH'/);
  assert.match(api, /create_supplier_b2b_incident/);
  assert.match(api, /update_supplier_b2b_incident/);
  assert.match(api, /UPDATABLE_FIELDS = new Set\(\['status','severity','assigned_admin_id','next_update_at'\]\)/);
  assert.match(api, /money_actions_enabled: false/);
  assert.doesNotMatch(api, /supplier_b2b_commission_ledger|admin_review_supplier_b2b_settlement|admin_review_supplier_b2b_dispute/);
});

test('only configured administrators can be assigned and removal is audited', () => {
  const assignmentMigration = read('supabase/migrations/20261206141328_supplier_b2b_incident_assignee_allowlist.sql');
  assert.ok(api.includes('/rest/v1/admin_allowlist?select=user_id,email&order=email.asc'));
  assert.ok(api.includes('await assertConfiguredIncidentAssignee(assignedAdminId);'));
  assert.ok(api.includes('await assertConfiguredIncidentAssignee(changes.assigned_admin_id);'));
  assert.ok(assignmentMigration.includes('foreign key (assigned_admin_id)'));
  assert.ok(assignmentMigration.includes('references public.admin_allowlist(user_id)'));
  assert.ok(assignmentMigration.includes('on delete set null'));
  assert.ok(assignmentMigration.includes('before delete on public.admin_allowlist'));
  assert.ok(assignmentMigration.includes('insert into public.supplier_b2b_incident_events'));
  assert.ok(assignmentMigration.includes('admin_allowlist_removed'));
  assert.ok(admin.includes('select id="b2b-incident-assignee" name="assigned_admin_id"'));
  assert.ok(admin.includes('b2bIncidentAssigneeOptions'));
  assert.ok(!admin.includes('name="assigned_admin_id" maxlength="36"'));
});

test('incident API and route do not add payment, refund, payout or order mutation actions', () => {
  assert.match(server, /'\/api\/admin\/b2b-incidents': '\.\/api\/admin\/b2b-incidents\.js'/);
  assert.doesNotMatch(api, /flutterwave|opay|palmpay|refund|payout|bank transfer/i);
  assert.doesNotMatch(migration, /update public\.supplier_b2b_orders|update public\.supplier_b2b_commission_ledger|insert into public\.supplier_b2b_commission_ledger/i);
  assert.match(migration, /references public\.supplier_b2b_orders\(id\)/i);
});

test('admin B2B incident queue is connected and uses the responsive admin form patterns', () => {
  assert.match(admin, /data-tab="b2b-incidents"/);
  assert.match(admin, /tab==='b2b-incidents'\?b2bIncidentsView\(\)/);
  assert.match(admin, /if\(tab==='b2b-incidents'\)loadB2bIncidents\(\)/);
  assert.match(admin, /function b2bIncidentsView\(\)/);
  assert.match(admin, /function loadB2bIncidents\(\)/);
  assert.match(admin, /function renderB2bIncidents\(\)/);
  assert.match(admin, /data-b2b-incident-update/);
  assert.match(admin, /b2b-incident-status-filter/);
  assert.match(admin, /b2b-incident-severity-filter/);
  assert.match(admin, /Do not enter passwords, identity-document contents, full bank details or payment credentials/);
  assert.match(admin, /\.product-form\{grid-template-columns:1fr\}/);
  assert.match(packageJson.scripts['test:b2b-incidents'], /node --test test\/b2b-incident-register\.test\.js/);
});

test('follow-up monitoring treats due active incidents as overdue and ignores closed work', () => {
  const now = Date.parse('2026-12-06T12:00:00.000Z');
  const overdueCritical = incidentApi.getIncidentAttention({
    status: 'open', severity: 'p0', assigned_admin_id: null,
    next_update_at: '2026-12-06T11:59:59.000Z'
  }, now);
  assert.deepEqual(overdueCritical, {
    is_active: true, is_overdue: true, is_unassigned: true, is_critical: true
  });

  const futureAssigned = incidentApi.getIncidentAttention({
    status: 'investigating', severity: 'p1', assigned_admin_id: 'admin-1',
    next_update_at: '2026-12-06T12:00:01.000Z'
  }, now);
  assert.deepEqual(futureAssigned, {
    is_active: true, is_overdue: false, is_unassigned: false, is_critical: true
  });

  const resolvedPast = incidentApi.getIncidentAttention({
    status: 'resolved', severity: 'p0', assigned_admin_id: null,
    next_update_at: '2026-12-01T00:00:00.000Z'
  }, now);
  assert.deepEqual(resolvedPast, {
    is_active: false, is_overdue: false, is_unassigned: false, is_critical: false
  });
});

test('follow-up summary counts active, overdue, unassigned and critical incidents deterministically', () => {
  const now = Date.parse('2026-12-06T12:00:00.000Z');
  const summary = incidentApi.getIncidentAttentionSummary([
    { status: 'open', severity: 'p0', next_update_at: '2026-12-06T11:00:00.000Z' },
    { status: 'monitoring', severity: 'p2', assigned_admin_id: 'admin-2', next_update_at: '2026-12-06T11:00:00.000Z' },
    { status: 'investigating', severity: 'p1', assigned_admin_id: 'admin-3', next_update_at: '2026-12-06T13:00:00.000Z' },
    { status: 'closed', severity: 'p0', next_update_at: '2026-12-06T10:00:00.000Z' }
  ], now);
  assert.deepEqual(summary, { active: 3, overdue: 2, unassigned: 1, critical: 2 });
});

test('assignee filter is connected to the admin queue and server-side PostgREST query', () => {
  assert.match(api, /assigned_to/);
  assert.match(api, /getIncidentAssigneeFilter/);
  assert.match(api, /assigned_admin_id=is\.null/);
  assert.match(admin, /b2b-incident-assignee-filter/);
  assert.match(admin, /Assigned to me/);
  assert.match(admin, /All assignments/);
  assert.match(admin, /params\.set\('assigned_to'/);
});

test('overdue-only endpoint and admin filter use explicit next-update timestamps', () => {
  assert.match(api, /overdue_only/);
  assert.match(api, /next_update_at=lte/);
  assert.match(api, /Overdue follow-ups only apply to active incidents/);
  assert.match(admin, /b2b-incident-overdue-filter/);
  assert.match(admin, /attention_summary/);
  assert.match(admin, /b2b-incident-overdue/);
  assert.match(admin, /Follow-up overdue/);
  assert.match(admin, /Unassigned on this page/);
});

test('incident CSV export is limited to the visible filtered page and protects spreadsheet formulas', () => {
  assert.ok(admin.includes('Export current page CSV'));
  assert.ok(admin.includes('CSV contains only this filtered page'));
  assert.ok(admin.includes('Older incidents to export another page'));
  assert.ok(admin.includes('const incidents=Array.isArray(b2bIncidentState.incidents)'));
  assert.ok(admin.includes('related_b2b_order_id'));
  assert.ok(admin.includes('related_supplier_id'));
  assert.ok(admin.includes('b2bIncidentCsvCell'));

  const helperStart = admin.indexOf('function b2bIncidentCsvCell(value){');
  const helperEnd = admin.indexOf('\n}', helperStart);
  assert.ok(helperStart >= 0 && helperEnd > helperStart, 'CSV cell helper should be present');
  const helperBody = admin.slice(helperStart + 'function b2bIncidentCsvCell(value){'.length, helperEnd);
  const csvCell = new Function('value', helperBody);
  assert.equal(csvCell('=HYPERLINK("https://example.invalid")'), "\"'=HYPERLINK(\"\"https://example.invalid\"\")\"");
  assert.equal(csvCell('line, one\nline "two"'), '"line, one\nline ""two"""');

  const exportStart = admin.indexOf('function exportB2bIncidentPageCsv(){');
  const exportEnd = admin.indexOf('\nfunction ', exportStart + 1);
  const exportBody = admin.slice(exportStart, exportEnd > exportStart ? exportEnd : undefined);
  assert.doesNotMatch(exportBody, /incident\.description|event\.note|metadata/);
  assert.ok(exportBody.includes('b2bIncidentState.incidents'));
});


test('all-matching incident export is admin-only, stable-cursor paginated and capped at 5,000 safe fields', () => {
  assert.ok(api.includes("queryValue(req, 'export') === 'true'"));
  assert.ok(api.includes('loadIncidentRegisterExport('));
  assert.ok(api.includes('INCIDENT_EXPORT_PAGE_SIZE = 500'));
  assert.ok(api.includes('INCIDENT_EXPORT_MAX_RECORDS = 5000'));
  const exportStart = api.indexOf('async function loadIncidentRegisterExport');
  const exportEnd = api.indexOf('\nmodule.exports = async function', exportStart);
  assert.ok(exportStart >= 0 && exportEnd > exportStart);
  const source = api.slice(exportStart, exportEnd);
  assert.ok(source.includes('Prefer: \'count=exact\''));
  assert.ok(source.includes('getIncidentCursorFilter(last.created_at, last.id)'));
  assert.ok(source.includes('total_matching: matchingTotal'));
  assert.ok(source.includes('complete: !truncated'));
  assert.match(source, /select=id,title,category,severity,status,assigned_admin_id,next_update_at,related_order_id,related_supplier_id,created_at,updated_at/);
  assert.doesNotMatch(source, /description|supplier_b2b_incident_events|rpc\(/i);
  assert.ok(api.includes('Partial export: the first 5,000 matching incidents were included'));
});

test('all-matching incident CSV records completeness, protects formulas and excludes descriptions and audit notes', () => {
  const cellStart = admin.indexOf('function b2bIncidentCsvCell(value){');
  const builderStart = admin.indexOf('function buildB2bIncidentRegisterExportCsv(result){');
  const exportStart = admin.indexOf('async function exportB2bIncidentFilteredCsv(){');
  assert.ok(cellStart >= 0 && builderStart > cellStart && exportStart > builderStart);
  const cellEnd = admin.indexOf('\n}', cellStart);
  const cellBody = admin.slice(cellStart + 'function b2bIncidentCsvCell(value){'.length, cellEnd);
  const builderBody = admin.slice(builderStart, exportStart);
  const csvCell = new Function('value', cellBody);
  const buildCsv = new Function('b2bIncidentCsvCell', builderBody + '; return buildB2bIncidentRegisterExportCsv;')(csvCell);
  const csv = buildCsv({
    complete: false, truncated: true, records_exported: 5000, total_matching: 5342,
    generated_at: '2026-12-06T12:00:00.000Z',
    incidents: [{
      id: '11111111-1111-4111-8111-111111111111',
      title: '=HYPERLINK("https://example.invalid")', category: 'supplier',
      severity: 'p1', status: 'open', assigned_admin_id: null,
      next_update_at: '2026-12-06T11:00:00.000Z',
      related_order_id: '22222222-2222-4222-8222-222222222222',
      related_supplier_id: null, created_at: '2026-12-06T10:00:00.000Z',
      updated_at: '2026-12-06T11:00:00.000Z',
      attention: { is_overdue: true, is_unassigned: true },
      description: 'private incident description', note: 'restricted audit note'
    }]
  });
  assert.ok(csv.startsWith('\uFEFF'));
  assert.match(csv, /metadata.*partial/s);
  assert.match(csv, /5000/);
  assert.match(csv, /5342/);
  assert.match(csv, /'=HYPERLINK/);
  assert.match(csv, /incident/);
  assert.match(csv, /yes.*yes/s);
  assert.doesNotMatch(csv, /private incident description|restricted audit note/);
  assert.ok(admin.includes('Export all matching CSV (max 5,000)'));
  assert.ok(admin.includes('params.set(\'export\',\'true\')'));
  assert.ok(admin.includes('Preparing export…'));
  assert.ok(admin.includes('exportB2bIncidentFilteredCsv'));
});

test('incident creation-date filters validate calendar dates and use inclusive WAT date boundaries', () => {
  const range = incidentApi.getIncidentCreatedAtFilter('2026-12-01', '2026-12-02');
  const decoded = decodeURIComponent(range.slice('&and='.length));
  assert.equal(
    decoded,
    '(created_at.gte.2026-11-30T23:00:00.000Z,created_at.lt.2026-12-02T23:00:00.000Z)'
  );
  assert.ok(incidentApi.getIncidentCreatedAtFilter('2026-12-01', '').includes('created_at.gte'));
  assert.ok(incidentApi.getIncidentCreatedAtFilter('', '2026-12-02').includes('created_at.lt'));
  assert.equal(incidentApi.getIncidentCreatedAtFilter('', ''), '');
  assert.throws(() => incidentApi.getIncidentCreatedAtFilter('2026-02-30', ''), /valid calendar date/);
  assert.throws(() => incidentApi.getIncidentCreatedAtFilter('12-01-2026', ''), /YYYY-MM-DD/);
  assert.throws(() => incidentApi.getIncidentCreatedAtFilter('2026-12-03', '2026-12-02'), /cannot be after/);
});

test('incident opened-date filters are applied server-side before stable cursor pagination', () => {
  assert.ok(api.includes('getIncidentCreatedAtFilter'));
  assert.ok(api.includes("queryValue(req, 'opened_from')"));
  assert.ok(api.includes("queryValue(req, 'opened_to')"));
  assert.ok(api.includes('assignedFilter + createdAtFilter + cursorFilter'));
  assert.ok(admin.includes('b2b-incident-opened-from'));
  assert.ok(admin.includes('b2b-incident-opened-to'));
  assert.ok(admin.includes("params.set('opened_from',openedFrom.value)"));
  assert.ok(admin.includes("params.set('opened_to',openedTo.value)"));
  assert.ok(admin.includes('openedFrom)openedFrom.onchange=()=>{resetB2bIncidentPagination();'));
  assert.ok(admin.includes('openedTo)openedTo.onchange=()=>{resetB2bIncidentPagination();'));
});

test('incident category filters accept only known categories and apply before cursor pagination', () => {
  assert.ok(api.includes("const category = queryValue(req, 'category')"));
  assert.ok(api.includes("!CATEGORIES.has(category)"));
  assert.ok(api.includes("const categoryFilter = category && category !== 'all'"));
  assert.ok(api.includes('severityFilter + categoryFilter + overdueFilter'));
  assert.ok(admin.includes('b2b-incident-category-filter'));
  assert.ok(admin.includes('flex-wrap:wrap;gap:8px;align-items:flex-end'));
  assert.ok(admin.includes("params.set('category',category.value)"));
  assert.ok(admin.includes("category.onchange=()=>{resetB2bIncidentPagination();loadB2bIncidents();}"));
  assert.ok(admin.includes('Export current page CSV'));

  const values = ['buyer_support','supplier','fulfilment','payment_verification','dispute','settlement','security','data_integrity','platform','other'];
  for (const value of values) assert.ok(api.includes("'" + value + "'"));
  assert.ok(!api.includes("category = queryValue(req, 'category') &&"));
});

test('incident analytics summarizes status, category, severity and eight WAT weeks', () => {
  const now = new Date('2026-12-06T10:00:00.000Z');
  const rows = [
    { id: '1', status: 'open', severity: 'p0', category: 'supplier', assigned_admin_id: null, next_update_at: '2026-12-06T09:00:00.000Z', created_at: '2026-11-30T00:00:00.000Z' },
    { id: '2', status: 'investigating', severity: 'p1', category: 'security', assigned_admin_id: 'admin-1', next_update_at: '2026-12-06T11:00:00.000Z', created_at: '2026-12-01T00:00:00.000Z' },
    { id: '3', status: 'resolved', severity: 'p2', category: 'supplier', assigned_admin_id: null, next_update_at: null, created_at: '2026-11-24T00:00:00.000Z' },
    { id: '4', status: 'closed', severity: 'p3', category: 'platform', assigned_admin_id: null, next_update_at: null, created_at: '2026-10-01T00:00:00.000Z' }
  ];
  const report = incidentApi.getIncidentAnalyticsSummary(rows, now, false);
  assert.deepEqual(report.metrics, { total: 4, active: 2, overdue: 1, unassigned: 1, critical: 2 });
  assert.equal(report.status_counts.open, 1);
  assert.equal(report.status_counts.investigating, 1);
  assert.equal(report.status_counts.resolved, 1);
  assert.equal(report.status_counts.closed, 1);
  assert.equal(report.category_counts.supplier, 2);
  assert.equal(report.category_counts.security, 1);
  assert.equal(report.severity_counts.p1, 1);
  assert.equal(report.weekly_trend.length, 8);
  assert.equal(report.weekly_trend.find(item => item.week_start === '2026-11-30').count, 2);
  assert.equal(report.weekly_trend.find(item => item.week_start === '2026-11-23').count, 1);
  assert.equal(report.complete, true);
  assert.equal(report.truncated, false);
});


test('incident analytics reports active workload for configured admins without exposing user IDs', () => {
  const now = new Date('2026-12-06T12:00:00.000Z');
  const first = '11111111-1111-4111-8111-111111111111';
  const second = '22222222-2222-4222-8222-222222222222';
  const report = incidentApi.getIncidentAnalyticsSummary([
    { status: 'open', severity: 'p0', assigned_admin_id: first, next_update_at: '2026-12-06T11:00:00.000Z' },
    { status: 'investigating', severity: 'p2', assigned_admin_id: first, next_update_at: '2026-12-06T13:00:00.000Z' },
    { status: 'monitoring', severity: 'p1', assigned_admin_id: second, next_update_at: '2026-12-06T10:00:00.000Z' },
    { status: 'closed', severity: 'p0', assigned_admin_id: second, next_update_at: '2026-12-06T09:00:00.000Z' },
    { status: 'open', severity: 'p2', assigned_admin_id: null, next_update_at: '2026-12-06T11:00:00.000Z' }
  ], now, false, [
    { id: first, email: 'first-admin@example.com' },
    { id: second, email: 'second-admin@example.com' },
    { id: '33333333-3333-4333-8333-333333333333', email: 'zero-admin@example.com' }
  ]);
  assert.deepEqual(report.assignee_workload, [
    { email: 'first-admin@example.com', active: 2, overdue: 1, critical: 1 },
    { email: 'second-admin@example.com', active: 1, overdue: 1, critical: 1 },
    { email: 'zero-admin@example.com', active: 0, overdue: 0, critical: 0 }
  ]);
  assert.doesNotMatch(JSON.stringify(report.assignee_workload), new RegExp(first + '|' + second));
  assert.ok(admin.includes('Active workload by administrator'));
  assert.ok(admin.includes('b2bIncidentAssigneeWorkloadRows'));
  assert.ok(admin.includes('Workload distribution'));
  assert.ok(admin.includes('workload_distribution'));
});


test('incident analytics summarizes workload distribution and active unassigned incidents', () => {
  const first = '11111111-1111-4111-8111-111111111111';
  const second = '22222222-2222-4222-8222-222222222222';
  const report = incidentApi.getIncidentAnalyticsSummary([
    { status: 'open', severity: 'p0', assigned_admin_id: first, next_update_at: '2026-12-06T11:00:00.000Z' },
    { status: 'investigating', severity: 'p2', assigned_admin_id: first, next_update_at: '2026-12-06T13:00:00.000Z' },
    { status: 'monitoring', severity: 'p1', assigned_admin_id: second, next_update_at: '2026-12-06T10:00:00.000Z' },
    { status: 'open', severity: 'p2', assigned_admin_id: null, next_update_at: '2026-12-06T11:00:00.000Z' }
  ], new Date('2026-12-06T12:00:00.000Z'), false, [
    { id: first, email: 'first-admin@example.com' },
    { id: second, email: 'second-admin@example.com' },
    { id: '33333333-3333-4333-8333-333333333333', email: 'zero-admin@example.com' }
  ]);
  assert.deepEqual(report.workload_distribution, {
    configured_admins: 3,
    admins_with_active: 2,
    average_active_per_admin: 1,
    max_active: 2,
    busiest_admin_email: 'first-admin@example.com',
    unassigned_active: 1
  });
});

test('incident analytics groups active incidents into creation-age buckets', () => {
  const now = new Date('2026-12-06T12:00:00.000Z');
  const report = incidentApi.getIncidentAnalyticsSummary([
    { status: 'open', created_at: '2026-12-06T11:00:00.000Z' },
    { status: 'open', created_at: '2026-12-04T12:00:00.000Z' },
    { status: 'investigating', created_at: '2026-12-02T12:00:00.000Z' },
    { status: 'monitoring', created_at: '2026-11-28T12:00:00.000Z' },
    { status: 'open', created_at: '2026-11-01T12:00:00.000Z' },
    { status: 'closed', created_at: '2026-10-01T12:00:00.000Z' },
    { status: 'open', created_at: 'invalid-date' }
  ], now);
  assert.deepEqual(report.active_age_buckets.map(item => item.count), [1, 1, 1, 1, 1]);
  assert.ok(admin.includes('Active incident age'));
  assert.ok(admin.includes('active_age_buckets'));
});

test('incident analytics groups active incidents by time since last recorded update', () => {
  const now = new Date('2026-12-06T12:00:00.000Z');
  const report = incidentApi.getIncidentAnalyticsSummary([
    { status: 'open', created_at: '2026-12-01T12:00:00.000Z', updated_at: '2026-12-06T11:30:00.000Z' },
    { status: 'open', created_at: '2026-12-01T12:00:00.000Z', updated_at: '2026-12-04T12:00:00.000Z' },
    { status: 'investigating', created_at: '2026-12-01T12:00:00.000Z', updated_at: '2026-12-02T12:00:00.000Z' },
    { status: 'monitoring', created_at: '2026-12-01T12:00:00.000Z', updated_at: '2026-11-28T12:00:00.000Z' },
    { status: 'open', created_at: '2026-12-01T12:00:00.000Z', updated_at: '2026-12-07T12:00:00.000Z' },
    { status: 'closed', created_at: '2026-12-01T12:00:00.000Z', updated_at: '2026-11-01T12:00:00.000Z' },
    { status: 'open', created_at: '2026-12-01T12:00:00.000Z', updated_at: 'invalid-date' }
  ], now);
  assert.deepEqual(report.update_freshness_buckets.map(item => item.count), [1, 1, 1, 1, 2]);
  assert.ok(admin.includes('Update freshness'));
  assert.ok(admin.includes('update_freshness_buckets'));
  assert.ok(api.includes('created_at,updated_at,resolved_at,closed_at,status'));
});

test('incident analytics reports resolution and closure turnaround for completed incidents only', () => {
  const now = new Date('2026-12-06T12:00:00.000Z');
  const report = incidentApi.getIncidentAnalyticsSummary([
    { status: 'resolved', created_at: '2026-12-06T06:00:00.000Z', resolved_at: '2026-12-06T12:00:00.000Z' },
    { status: 'resolved', created_at: '2026-12-04T12:00:00.000Z', resolved_at: '2026-12-06T12:00:00.000Z' },
    { status: 'resolved', created_at: '2026-12-01T12:00:00.000Z', resolved_at: '2026-12-06T12:00:00.000Z' },
    { status: 'resolved', created_at: '2026-11-22T12:00:00.000Z', resolved_at: '2026-12-06T12:00:00.000Z' },
    { status: 'closed', created_at: '2026-10-27T12:00:00.000Z', resolved_at: null, closed_at: '2026-12-06T12:00:00.000Z' },
    { status: 'closed', created_at: '2026-12-01T12:00:00.000Z', resolved_at: null, closed_at: 'invalid-date' },
    { status: 'resolved', created_at: '2026-12-01T12:00:00.000Z', resolved_at: '2026-12-07T12:00:00.000Z' },
    { status: 'open', created_at: '2026-12-01T12:00:00.000Z', resolved_at: '2026-12-01T13:00:00.000Z' }
  ], now);
  assert.deepEqual(report.completion_summary.buckets.map(item => item.count), [1, 1, 1, 1, 1, 2]);
  assert.equal(report.completion_summary.completed_incidents, 5);
  assert.equal(report.completion_summary.average_resolution_hours, 294);
  assert.equal(report.completion_summary.median_resolution_hours, 120);
  assert.equal(report.completion_summary.unknown_completion_time, 2);
  assert.ok(admin.includes('Completed incident turnaround'));
  assert.ok(admin.includes('completion_summary'));
  assert.ok(api.includes('created_at,updated_at,resolved_at,closed_at,status'));
});

test('incident analytics reads exact PostgREST counts to detect server-side row caps', () => {
  const response = { headers: { get: name => name === 'content-range' ? '0-499/5342' : null } };
  assert.equal(incidentApi.getIncidentCountRangeTotal(response), 5342);
  assert.equal(incidentApi.getIncidentCountRangeTotal({ headers: { get: () => '0-99/*' } }), null);
  assert.equal(incidentApi.getIncidentCountRangeTotal({ headers: { get: () => null } }), null);
  assert.ok(api.includes("headers: { Prefer: 'count=exact' }"));
  assert.ok(api.includes('matchingTotal !== null && incidents.length < matchingTotal'));
  assert.ok(api.includes('total_matching: matchingTotal'));
});

test('incident analytics marks a capped report as partial', () => {
  const report = incidentApi.getIncidentAnalyticsSummary(
    [{ status: 'open', severity: 'p2', category: 'platform', created_at: '2026-12-01T00:00:00Z' }],
    new Date('2026-12-06T10:00:00Z'),
    true
  );
  assert.equal(report.records_analyzed, 1);
  assert.equal(report.truncated, true);
  assert.equal(report.complete, false);
  assert.ok(api.includes('INCIDENT_ANALYTICS_MAX_RECORDS = 5000'));
  assert.ok(api.includes('INCIDENT_ANALYTICS_PAGE_SIZE = 500'));
  assert.ok(api.includes('at least 5,000 matching incidents exist'));
});

test('incident analytics is admin-only, read-only and reuses active filters without visible page cursor', () => {
  assert.ok(api.includes('const admin = await requireAdmin(req, res)'));
  assert.ok(api.includes("queryValue(req, 'summary') === 'true'"));
  assert.ok(api.includes('loadIncidentAnalytics('));
  assert.ok(api.includes('statusFilter + severityFilter + categoryFilter + overdueFilter + assignedFilter + createdAtFilter'));
  assert.ok(api.includes('select=id,created_at,updated_at,resolved_at,closed_at,status,severity,category,assigned_admin_id,next_update_at'));
  const analyticsSource = api.slice(api.indexOf('async function loadIncidentAnalytics'), api.indexOf('module.exports = async function'));
  assert.ok(!analyticsSource.includes('supplier_b2b_incident_events'));
  assert.ok(!analyticsSource.includes('method:'));
  assert.ok(!analyticsSource.includes('rpc('));
  assert.ok(admin.includes('Load analytics'));
  assert.ok(admin.includes('b2bIncidentCurrentFilterParams()'));
  assert.ok(admin.includes('Refresh analytics'));
  assert.ok(admin.includes('weekly_trend'));
  assert.ok(admin.includes('By category'));
  assert.ok(admin.includes('By status'));
  assert.ok(admin.includes('5,000 matching records'));
  assert.ok(admin.includes('report.total_matching'));
  assert.ok(admin.includes('resetB2bIncidentAnalytics()'));
});

test('incident analytics CSV exports aggregate metrics and weekly trends with formula protection', () => {
  const cellStart = admin.indexOf('function b2bIncidentCsvCell(value){');
  const builderStart = admin.indexOf('function buildB2bIncidentAnalyticsCsv(report,filters){');
  const exportStart = admin.indexOf('function exportB2bIncidentAnalyticsCsv(){');
  assert.ok(cellStart >= 0 && builderStart > cellStart && exportStart > builderStart);
  const cellEnd = admin.indexOf('\n}', cellStart);
  assert.ok(cellEnd > cellStart, 'CSV cell helper body should be present');
  const cellBody = admin.slice(cellStart + 'function b2bIncidentCsvCell(value){'.length, cellEnd);
  const builderBody = admin.slice(builderStart, exportStart);
  const csvCell = new Function('value', cellBody);
  const buildCsv = new Function('b2bIncidentCsvCell', builderBody + '; return buildB2bIncidentAnalyticsCsv;')(csvCell);
  const report = {
    complete: false, truncated: true, records_analyzed: 5000, total_matching: 5342,
    generated_at: '2026-12-06T12:00:00.000Z',
    metrics: { total: 5000, active: 12, overdue: 3, unassigned: 2, critical: 1 },
    status_counts: { open: 8, closed: 4 },
    category_counts: { supplier: 5, security: 3 },
    severity_counts: { p0: 1, p1: 2, p2: 6, p3: 3 },
    weekly_trend: [{ week_start: '2026-11-30', count: 4 }],
    assignee_workload: [{ email: 'owner@example.com', active: 6, overdue: 2, critical: 1 }]
  };
  const csv = buildCsv(report, { category: '=FORMULA()', opened_from: '2026-12-01' });
  assert.ok(csv.startsWith('\uFEFF'));
  assert.match(csv, /metadata","report_status","partial"/);
  assert.match(csv, /metadata","records_analyzed","5000"/);
  assert.match(csv, /metadata","total_matching","5342"/);
  assert.match(csv, /filter","category","'=FORMULA\(\)"/);
  assert.match(csv, /summary","overdue","3"/);
  assert.match(csv, /status","open","8"/);
  assert.match(csv, /category","supplier","5"/);
  assert.match(csv, /severity","p1","2"/);
  assert.ok(csv.includes('"assignee_workload","owner@example.com","6","overdue=2; critical=1"'));
  assert.match(csv, /weekly_opened","2026-11-30","4"/);
  assert.doesNotMatch(csv, /private incident description|restricted audit note|incident_id/);
  assert.ok(admin.includes('b2b-incident-analytics-export'));
  assert.ok(admin.includes('exportB2bIncidentAnalyticsCsv'));
  assert.ok(admin.includes('if(exportButton)exportButton.disabled=true'));
  assert.ok(admin.includes('exportButton.disabled=false'));
});
