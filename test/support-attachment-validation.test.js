const test = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizeSupportAttachments,
  validSupportAttachmentPath
} = require('../lib/support/attachments');

const conversationId = '11111111-2222-4333-8444-555555555555';
const fileId = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const baseUrl = 'https://shopmore-test.supabase.co';
const path = conversationId + '/' + fileId + '.jpg';
const valid = {
  name: 'receipt photo',
  type: 'image/jpeg',
  path,
  url: baseUrl + '/storage/v1/object/sign/support-attachments/' + path + '?token=test-token'
};

test('support attachments accept only a signed URL for the exact conversation-owned image object', () => {
  const result = normalizeSupportAttachments(conversationId, [valid], baseUrl);
  assert.deepEqual(result, [valid]);
});

test('support attachment names are bounded and control characters are removed', () => {
  const result = normalizeSupportAttachments(conversationId, [{
    ...valid,
    name: 'receipt\nphoto\u0000' + 'x'.repeat(140)
  }], baseUrl);
  assert.equal(result[0].name.includes('\n'), false);
  assert.equal(result[0].name.includes('\u0000'), false);
  assert.equal(result[0].name.length, 120);
});

test('support attachments reject sibling paths, traversal, and non-generated filenames', () => {
  for (const unsafePath of [
    conversationId + '-other/' + fileId + '.jpg',
    conversationId + '/../' + fileId + '.jpg',
    conversationId + '/nested/' + fileId + '.jpg',
    conversationId + '/receipt.jpg'
  ]) {
    assert.equal(validSupportAttachmentPath(conversationId, unsafePath, 'image/jpeg'), false);
    assert.throws(() => normalizeSupportAttachments(conversationId, [{ ...valid, path: unsafePath }], baseUrl));
  }
});

test('support attachments reject mismatched file extensions and MIME types', () => {
  assert.equal(validSupportAttachmentPath(conversationId, path, 'image/png'), false);
  assert.throws(() => normalizeSupportAttachments(conversationId, [{ ...valid, type: 'image/png' }], baseUrl));
});

test('support attachments reject external, mismatched, unsigned, and malformed preview URLs', () => {
  const badUrls = [
    'https://attacker.example/' + path,
    baseUrl + '/storage/v1/object/sign/support-attachments/' + conversationId + '/' + fileId + '.png?token=x',
    baseUrl + '/storage/v1/object/sign/support-attachments/' + path,
    'javascript:alert(1)'
  ];
  for (const url of badUrls) {
    assert.throws(() => normalizeSupportAttachments(conversationId, [{ ...valid, url }], baseUrl));
  }
});

test('support messages reject more than four attachments instead of silently truncating', () => {
  assert.throws(
    () => normalizeSupportAttachments(conversationId, Array.from({ length: 5 }, () => valid), baseUrl),
    /no more than four/
  );
});

test('support attachment API and admin preview both use the shared path validator', () => {
  const fs = require('node:fs');
  const pathModule = require('node:path');
  const root = pathModule.resolve(__dirname, '..');
  const chat = fs.readFileSync(pathModule.join(root, 'api/support/chat.js'), 'utf8');
  const admin = fs.readFileSync(pathModule.join(root, 'api/admin/support.js'), 'utf8');
  assert.match(chat, /normalizeSupportAttachments\(id,body\.attachments,SUPABASE_URL\)/);
  assert.match(admin, /validSupportAttachmentPath\(id,path,type\)/);
});
