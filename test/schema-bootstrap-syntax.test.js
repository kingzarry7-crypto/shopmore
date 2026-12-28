'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('fresh-install schema uses valid paired PostgreSQL dollar-quote delimiters', () => {
  const schema = fs.readFileSync(path.join(__dirname, '..', 'supabase/schema.sql'), 'utf8');
  assert.doesNotMatch(schema, /\\bas\\s+\\$(?!\\$)/i, 'function bodies must use a valid dollar-quote delimiter');
  assert.equal((schema.match(/\\$\\$/g) || []).length % 2, 0, 'dollar-quote delimiters must be paired');
});
