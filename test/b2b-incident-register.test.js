'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const migration = read('supabase/migrations/20261206190000_supplier_b2b_incident_register.sql');
const api = read('api/admin/b2b-incidents.js');
const server = read('server.js');
const admin = read('admin.html');
const packageJson = JSON.parse(read('package.json'));
const incidentApi = require('../api/admin/b2b-incidents');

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

test('overdue-only endpoint and admin filter use explicit next-update timestamps', () => {
  assert.match(api, /overdue_only/);
  assert.match(api, /next_update_at=lte/);
  assert.match(api, /Overdue follow-ups only apply to active incidents/);
  assert.match(admin, /b2b-incident-overdue-filter/);
  assert.match(admin, /attention_summary/);
  assert.match(admin, /b2b-incident-overdue/);
  assert.match(admin, /Follow-up overdue/);
  assert.match(admin, /Unassigned active/);
});
