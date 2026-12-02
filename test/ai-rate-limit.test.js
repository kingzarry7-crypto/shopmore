const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('AI endpoint limits are shared, HMAC-hashed and fail closed', () => {
  const helper = read('api/_ai-rate-limit.js');
  const visual = read('api/visual-search.js');
  const chat = read('api/support/chat.js');
  assert.match(helper, /createHmac\('sha256', SERVICE_KEY\)/);
  assert.match(helper, /consume_shopmore_ai_rate_limit/);
  assert.match(helper, /typeof allowed !== 'boolean'/);
  assert.match(helper, /AI_RATE_LIMIT_UNAVAILABLE/);
  assert.match(visual, /bucket: 'visual_search', subject: ip, limit: 8, windowSeconds: 600/);
  assert.match(chat, /bucket:'support_chat',subject:ip,limit:25,windowSeconds:300/);
  assert.doesNotMatch(visual, /new Map\(\)/);
  assert.doesNotMatch(chat, /new Map\(\)/);
});

test('AI shared rate-limit migration is atomic and service-role only', () => {
  const sql = read('supabase/migrations/20261202180000_shopmore_ai_shared_rate_limit.sql');
  assert.match(sql, /pg_advisory_xact_lock/);
  assert.match(sql, /v_count\\s*>=\\s*p_limit/);
  assert.match(sql, /make_interval\\(secs => p_window_seconds\\)/);
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /revoke all on table public\\.shopmore_ai_rate_limits from public, anon, authenticated/i);
  assert.match(sql, /grant all on table public\\.shopmore_ai_rate_limits to service_role/i);
  assert.match(sql, /revoke all on function public\\.consume_shopmore_ai_rate_limit/);
  assert.match(sql, /grant execute on function public\\.consume_shopmore_ai_rate_limit\\(text, text, integer, integer\\) to service_role/i);
  assert.match(sql, /limit 100/);
});
