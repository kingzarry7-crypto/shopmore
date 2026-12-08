const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const chat = fs.readFileSync(path.join(root, 'api/support/chat.js'), 'utf8');
const admin = fs.readFileSync(path.join(root, 'admin.html'), 'utf8');
const adminApi = fs.readFileSync(path.join(root, 'api/admin/support.js'), 'utf8');

test('saved customer support messages are not reported as failed when automated context lookup fails', () => {
  const customerSave = chat.indexOf("const customerMessage=await saveMessage(id,'customer'");
  const contextTry = chat.indexOf('try{\n   context=await contextFor(message,verifiedOrder);', customerSave);
  assert.ok(customerSave >= 0 && contextTry > customerSave);
  assert.match(chat, /support context lookup failed after customer message was saved/);
  assert.match(chat, /products:\[\],productCatalogCount:0,productCategoryCounts:\{\},faqs:\[\],settings:\{\}/);
});

test('failed automated reply persistence queues the saved customer message for human support', () => {
  assert.match(chat, /assistantSaveError/);
  assert.match(chat, /optional order context after saving the customer message/);
  assert.match(chat, /saved support messages but could not refresh conversation queue metadata/);
  assert.match(chat, /status:'pending_support',priority:'high'/);
  assert.match(chat, /messages:\[customerMessage\],humanAvailable:true,waitingForHuman:true,assistantUnavailable:true/);
});

test('admin support inbox and selected conversation refresh while visible', () => {
  assert.match(admin, /setInterval\(async\(\)=>/);
  assert.match(admin, /document\.visibilityState!=='visible'/);
  assert.match(admin, /sb\.auth\.getSession\(\)/);
  assert.match(admin, /if\(supportState\.current\)await openSupport\(supportState\.current\)/);
  assert.match(admin, /},30000\)/);
});

test('administrator reply remains successful when conversation metadata update fails', () => {
  const save = adminApi.indexOf("const r=await supa('/rest/v1/support_messages'");
  const update = adminApi.indexOf("const updated=await supa('/rest/v1/support_conversations", save);
  assert.ok(save >= 0 && update > save);
  assert.match(adminApi, /if\(!updated\.ok\)conversationUpdatePending=true/);
  assert.match(adminApi, /return json\(res,201,\{message:savedMessage,conversationUpdatePending\}\)/);
  assert.match(admin, /Reply saved, but the conversation status could not be updated/);
  assert.match(admin, /finally\{if\(submit\)submit\.disabled=false\}/);
});
