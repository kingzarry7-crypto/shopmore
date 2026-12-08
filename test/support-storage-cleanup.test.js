const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  listSupportAttachmentPaths,
  removeSupportAttachmentPaths
} = require('../lib/support/storage');

const conversationId = '11111111-2222-4333-8444-555555555555';

function response(ok, payload) {
  return { ok, json: async () => payload };
}

test('support storage listing paginates and recursively finds every conversation attachment', async () => {
  const calls = [];
  const rootEntries = Array.from({ length: 100 }, (_, index) => ({
    name: 'image-' + index + '.jpg', id: 'object-' + index, metadata: {}
  }));
  rootEntries[10] = { name: 'nested', id: null, metadata: null };
  const supa = async (url, options) => {
    calls.push({ url, options });
    const body = JSON.parse(options.body);
    if (body.prefix === conversationId + '/') {
      return response(true, body.offset === 0 ? rootEntries : [{
        name: 'last.jpg', id: 'object-last', metadata: {}
      }]);
    }
    if (body.prefix === conversationId + '/nested/') {
      return response(true, [{ name: 'nested-image.webp', id: 'nested-object', metadata: {} }]);
    }
    throw new Error('Unexpected storage prefix: ' + body.prefix);
  };

  const paths = await listSupportAttachmentPaths(supa, conversationId);
  assert.equal(paths.length, 101);
  assert.ok(paths.includes(conversationId + '/last.jpg'));
  assert.ok(paths.includes(conversationId + '/nested/nested-image.webp'));
  assert.ok(calls.some(call => JSON.parse(call.options.body).offset === 100));
});

test('support storage listing rejects malformed conversation IDs and incomplete listings', async () => {
  await assert.rejects(() => listSupportAttachmentPaths(async () => response(true, []), '../other'));
  await assert.rejects(() => listSupportAttachmentPaths(async () => response(false, []), conversationId));
  await assert.rejects(() => listSupportAttachmentPaths(async () => response(true, {}), conversationId));
});

test('support storage deletion uses bounded batches and stops on a failed batch', async () => {
  const calls = [];
  const paths = Array.from({ length: 201 }, (_, index) => conversationId + '/' + index + '.jpg');
  await removeSupportAttachmentPaths(async (url, options) => {
    calls.push(JSON.parse(options.body).prefixes);
    return response(true, {});
  }, paths);
  assert.deepEqual(calls.map(batch => batch.length), [100, 100, 1]);

  let attempts = 0;
  await assert.rejects(() => removeSupportAttachmentPaths(async () => {
    attempts += 1;
    return response(false, {});
  }, paths));
  assert.equal(attempts, 1);
});

test('support upload rolls back the object when secure preview signing fails', () => {
  const upload = fs.readFileSync(path.join(__dirname, '../api/support/attachment.js'), 'utf8');
  assert.match(upload, /if\(!signed\.ok\)[\s\S]*?removeSupportAttachmentPaths\(supa,\[path\]\)/);
  assert.match(upload, /A valid conversation ID is required/);
});

test('clearing support conversations enumerates first and never silently ignores cleanup failures', () => {
  const chat = fs.readFileSync(path.join(__dirname, '../api/support/chat.js'), 'utf8');
  assert.match(chat, /listSupportAttachmentPaths\(supa,id\)/);
  assert.match(chat, /removeSupportAttachmentPaths\(supa,attachmentPaths\)/);
  assert.ok(chat.indexOf('await removeSupportAttachmentPaths(supa,attachmentPaths)') < chat.indexOf("supa('/rest/v1/support_conversations?id=eq.'+encodeURIComponent(id),{method:'DELETE'}", chat.indexOf("if(action==='clear')")));
  assert.doesNotMatch(chat, /if\(listed\.ok\).*catch\(_cleanupError\)\{\}/);
});

test('unlinked upload cleanup verifies conversation ownership and preserves message-linked files', () => {
  const chatApi = fs.readFileSync(path.join(__dirname, '../api/support/chat.js'), 'utf8');
  const customerChat = fs.readFileSync(path.join(__dirname, '../support-chat.js'), 'utf8');
  const scanner = fs.readFileSync(path.join(__dirname, '../assets/visual-product-scan.js'), 'utf8');
  assert.match(chatApi, /action==='cleanup_unattached'/);
  assert.match(chatApi, /validSupportAttachmentPath\(id,path,type\)/);
  assert.match(chatApi, /support_messages\?conversation_id=eq\./);
  assert.match(chatApi, /referenced\.add\(attachment\.path\)/);
  assert.match(chatApi, /paths\.filter\(path=>!referenced\.has\(path\)\)/);
  assert.match(chatApi, /removeSupportAttachmentPaths\(supa,removable\)/);
  assert.match(customerChat, /cleanup_unattached/);
  assert.match(customerChat, /requestData&&Array\.isArray\(requestData\.attachments\)&&requestData\.attachments\.length/);
  assert.match(scanner, /action: 'cleanup_unattached'/);
});
