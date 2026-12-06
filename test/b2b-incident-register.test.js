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
