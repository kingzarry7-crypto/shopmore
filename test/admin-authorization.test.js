const { test } = require('node:test');
const assert = require('node:assert/strict');
const { isConfiguredAdmin } = require('../api/_supabase');

test('only an email explicitly listed in ADMIN_EMAILS is an administrator', () => {
  const previous = process.env.ADMIN_EMAILS;
  process.env.ADMIN_EMAILS = 'owner@example.com';
  try {
    assert.equal(isConfiguredAdmin('owner@example.com'), true);
    assert.equal(isConfiguredAdmin(' OWNER@EXAMPLE.COM '), true);
    assert.equal(isConfiguredAdmin('customer@example.com'), false);
    assert.equal(isConfiguredAdmin(''), false);
  } finally {
    if (previous === undefined) delete process.env.ADMIN_EMAILS;
    else process.env.ADMIN_EMAILS = previous;
  }
});
