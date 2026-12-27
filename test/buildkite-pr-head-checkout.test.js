'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('GitHub Actions triggers Buildkite against the PR head branch without requesting a synthetic merge ref', () => {
  const workflow = fs.readFileSync(path.join(__dirname, '..', '.github/workflows/trigger-buildkite.yml'), 'utf8');
  assert.match(workflow, /GITHUB_SHA:\s*\$\{\{ github\.event\.pull_request\.head\.sha \|\| github\.sha \}\}/);
  assert.match(workflow, /GITHUB_REF_NAME:\s*\$\{\{ github\.head_ref \|\| github\.ref_name \}\}/);
  assert.match(workflow, /SHOPMORE_PULL_REQUEST_NUMBER/);
  assert.match(workflow, /SHOPMORE_PULL_REQUEST_BASE_BRANCH/);
  assert.doesNotMatch(workflow, /pull_request:\s*\{/);
  assert.match(workflow, /commit:\s*\$commit/);
  assert.match(workflow, /branch:\s*\$branch/);
});
