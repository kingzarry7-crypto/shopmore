const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const chat = fs.readFileSync(path.join(root, 'api/support/chat.js'), 'utf8');
const admin = fs.readFileSync(path.join(root, 'admin.html'), 'utf8');
const adminApi = fs.readFileSync(path.join(root, 'api/admin/support.js'), 'utf8');
const supportClient = fs.readFileSync(path.join(root, 'support-chat.js'), 'utf8');
const readReceipts = fs.readFileSync(path.join(root, 'supabase/migrations/20261208190000_support_message_read_receipts.sql'), 'utf8');

test('saved customer support messages are not reported as failed when automated context lookup fails', () => {
  const customerSave = chat.indexOf("const customerMessage=await saveMessage(id,'customer'");
  const contextTry = chat.indexOf('try{\n    context=await contextFor(message,verifiedOrder);', customerSave);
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

test('support message read receipts are stored with a targeted unread lookup index', () => {
  assert.match(readReceipts, /add column if not exists is_read boolean not null default false/i);
  assert.match(readReceipts, /add column if not exists read_at timestamptz/i);
  assert.match(readReceipts, /support_messages_unread_by_conversation_idx/);
  assert.match(readReceipts, /where is_internal = false and is_read = false/i);
});

test('customer chat marks admin and assistant messages read when history is opened', () => {
  assert.match(chat, /sender_type=in\.\(admin,assistant\)&is_internal=eq\.false&is_read=eq\.false/);
  assert.match(chat, /is_read:true,read_at:new Date\(\)\.toISOString\(\)/);
  assert.match(chat, /select=id,sender_type,body,attachments,created_at,is_read,read_at/);
});

test('administrator conversation view marks customer messages read', () => {
  assert.match(adminApi, /sender_type=eq\.customer&is_internal=eq\.false&is_read=eq\.false/);
  assert.match(adminApi, /is_read:true,read_at:new Date\(\)\.toISOString\(\)/);
});

test('admin support inbox returns unread customer-message counts for each conversation', () => {
  assert.match(adminApi, /sender_type=eq\.customer&is_internal=eq\.false&is_read=eq\.false&select=conversation_id/);
  assert.match(adminApi, /unreadCounts\[row\.conversation_id\]/);
  assert.match(adminApi, /item\.unread_count=unreadCounts\[item\.id\]\|\|0/);
  assert.match(admin, /Number\(c\.unread_count\)>0/);
  assert.match(admin, /' unread<\/span>'/);
});

test('support read receipts are only marked after the corresponding history loads', () => {
  const customerHistory = chat.indexOf("if(action==='history')");
  const customerLoad = chat.indexOf("if(!r.ok)throw new Error('Could not load conversation history')", customerHistory);
  const customerRead = chat.indexOf("sender_type=in.(admin,assistant)", customerHistory);
  assert.ok(customerLoad >= 0 && customerRead > customerLoad);
  const adminOpen = adminApi.indexOf("if(id){");
  const adminLoad = adminApi.indexOf("if(!m.ok)throw new Error('Could not load conversation messages')", adminOpen);
  const adminRead = adminApi.indexOf("sender_type=eq.customer&is_internal=eq.false&is_read=eq.false", adminOpen);
  assert.ok(adminLoad >= 0 && adminRead > adminLoad);
});

test('customer replies reopen resolved support conversations into the correct queue', () => {
  assert.match(chat, /if\(conversation\.status==='pending_support'\|\|conversation\.assigned_admin_id\)/);
  assert.match(chat, /status:'pending_support',last_message_at:new Date\(\)\.toISOString\(\)/);
  assert.match(chat, /status:'pending_customer',last_message_at:new Date\(\)\.toISOString\(\)/);
  assert.match(adminApi, /\['open','pending_customer','pending_support','resolved'\]\.includes\(b\.status\)/);
  assert.match(adminApi, /if\(b\.status==='resolved'\)patch\.resolved_at/);
});

 
test('human-support escalation remains accepted when queue metadata update fails', () => {
  const escalation = chat.indexOf("if(action==='escalate')");
  const save = chat.indexOf("await saveMessage(id,'customer'", escalation);
  const update = chat.indexOf("let queueUpdatePending=false", escalation);
  const response = chat.indexOf("queueUpdatePending,message:", update);
  assert.ok(escalation >= 0 && save > escalation && update > save && response > update);
  assert.match(chat, /if\(!upd\.ok\)queueUpdatePending=true/);
  assert.match(supportClient, /if\(result\.queueUpdatePending\)/);
});

test('admin can claim an unassigned support conversation without overwriting another claim', () => {
  assert.match(adminApi, /if\(b\.claim===true\)\{patch\.assigned_admin_id=adminSession\.user\.id/);
  assert.match(adminApi, /assigned_admin_id,last_message_at/);
  assert.match(adminApi, /assigned_admin_id=is\.null/);
  assert.match(adminApi, /if\(b\.claim===true&&!updatedRows\.length\)return json\(res,409/);
  assert.match(admin, /id="support-claim"/);
  assert.match(admin, /claim:true/);
});


test('administrator support alerts notify only on new unread-count increases and avoid customer details', () => {
  assert.match(admin, /let supportUnreadSnapshot=null/);
  assert.match(admin, /data\.unreadCountsAvailable!==false/);
  assert.match(admin, /count>\(supportUnreadSnapshot\[conversation\.id\]\|\|0\)/);
  assert.match(admin, /newUnread>0\)msg\(newUnread\+' new unread customer support message'/);
  assert.match(admin, /customer names, email addresses, order numbers and message/);
  assert.match(admin, /supportUnreadSnapshot=nextUnread/);
});

test('admin support inbox filters status, priority, and assignment without losing polling state', () => {
  assert.match(admin, /id="support-filter-status"/);
  assert.match(admin, /id="support-filter-priority"/);
  assert.match(admin, /id="support-filter-assignment"/);
  assert.match(admin, /id="support-filter-sort"/);
  assert.match(admin, /supportInboxFilters\.status==='unresolved'&&status==='resolved'/);
  assert.match(admin, /supportInboxFilters\.priority!=='all'&&priority!==supportInboxFilters\.priority/);
  assert.match(admin, /supportInboxFilters\.assignment==='unassigned'/);
  assert.match(admin, /supportInboxFilters\.assignment==='assigned'/);
  assert.match(admin, /renderSupportInbox\(\)/);
  assert.match(admin, /support-filter-count/);
});

test('default support inbox prioritizes unresolved urgent conversations and oldest waiting first', () => {
  assert.match(admin, /status:'unresolved',priority:'all',assignment:'all',sort:'priority'/);
  assert.match(admin, /const priorityRank=\{urgent:0,high:1,normal:2,low:3\}/);
  assert.match(admin, /return aTime-bTime/);
  assert.match(admin, /Priority first · within page/);
  assert.match(admin, /supportInboxPageSize=100/);
});

test('admin support API paginates conversations with bounded limit and safe offset', () => {
  assert.match(adminApi, /requestedLimit=Number\.parseInt\(req\.query\?\.limit,10\)/);
  assert.match(adminApi, /Math\.min\(100,Math\.max\(1,requestedLimit\)\)/);
  assert.match(adminApi, /pageOffset=Number\.isFinite\(requestedOffset\)\?Math\.min\(1000000,Math\.max\(0,requestedOffset\)\):0/);
  assert.match(adminApi, /'&offset='\+pageOffset/);
  assert.match(adminApi, /hasMore:conversations\.length===pageLimit,limit:pageLimit,offset:pageOffset/);
});

test('admin support inbox navigation loads older conversations and preserves unread baselines', () => {
  assert.match(admin, /supportInboxPage=0,supportInboxHasMore=false/);
  assert.match(admin, /limit='\+supportInboxPageSize\+'&offset='\+\(supportInboxPage\*supportInboxPageSize\)/);
  assert.match(admin, /id="support-inbox-pagination"/);
  assert.match(admin, /supportInboxPage\+\+;loadSupport\(\)/);
  assert.match(admin, /supportInboxPage--;loadSupport\(\)/);
  assert.match(admin, /const nextUnread=\{\.\.\.\(supportUnreadSnapshot\|\|\{\}\)\}/);
  assert.match(admin, /supportInboxHasMore=!!data\.hasMore/);
});

test('support inbox status, priority, and assignment filters apply before API pagination', () => {
  assert.match(adminApi, /status==='unresolved'\?'&status=neq\.resolved'/);
  assert.match(adminApi, /\['open','pending_customer','pending_support','resolved'\]\.includes\(status\)/);
  assert.match(adminApi, /\['low','normal','high','urgent'\]\.includes\(priority\)/);
  assert.match(adminApi, /assignment==='unassigned'\?'&assigned_admin_id=is\.null'/);
  assert.match(adminApi, /assignment==='assigned'\?'&assigned_admin_id=not\.is\.null'/);
  assert.match(adminApi, /pageOffset\+statusFilter\+priorityFilter\+assignmentFilter/);
  assert.match(admin, /function supportInboxQuery\(\)/);
  assert.match(admin, /supportInboxQuery\(\)/);
  assert.match(admin, /supportInboxPage=0;loadSupport\(\)/);
});

test('support inbox filter and sort changes reload the selected server-side query from the first page', () => {
  assert.match(admin, /matches\('#support-filter-search,#support-filter-status,#support-filter-priority,#support-filter-assignment,#support-filter-sort'\)\)\{supportInboxPage=0;loadSupport\(\)\}/);
  assert.match(admin, /function supportInboxQuery\(\)/);
  assert.match(admin, /'&sort='\+encodeURIComponent\(sort\)/);
  assert.match(admin, /'&search='\+encodeURIComponent\(search\)/);
  assert.match(admin, /Priority first · within page/);
});

test('support inbox chronological sorting is applied by the API before pagination', () => {
  assert.match(adminApi, /sort==='oldest'\?'last_message_at\.asc':'last_message_at\.desc'/);
  assert.match(adminApi, /order='\+order\+'&limit='/);
  assert.match(admin, /'&sort='\+encodeURIComponent\(sort\)/);
  assert.match(admin, /Priority first · within page/);
  assert.match(admin, /#support-filter-status,#support-filter-priority,#support-filter-assignment,#support-filter-sort/);
  assert.match(admin, /supportInboxPage=0;loadSupport\(\)/);
});


test('support inbox search is validated and applied across customer name, email, order number and subject before pagination', () => {
  assert.match(adminApi, /search=String\(req\.query\?\.search\|\|''\)\.trim\(\)/);
  assert.match(adminApi, /search\.length>80/);
  assert.match(adminApi, /guest_name\.ilike\.\*/);
  assert.match(adminApi, /guest_email\.ilike\.\*/);
  assert.match(adminApi, /order_number\.ilike\.\*/);
  assert.match(adminApi, /subject\.ilike\.\*/);
  assert.match(adminApi, /encodeURIComponent\('\(guest_name\.ilike/);
  assert.match(adminApi, /assignmentFilter\+searchFilter/);
  assert.match(admin, /id="support-filter-search"/);
  assert.match(admin, /placeholder="Customer name, email, order number or subject"/);
  assert.match(admin, /'&search='\+encodeURIComponent\(search\)/);
  assert.match(admin, /#support-filter-search,#support-filter-status/);
  assert.match(admin, /event\.key==='Enter'/);
});

test('support inbox distinguishes empty search results and ignores stale refresh responses', () => {
  assert.match(admin, /No conversations found for “'\+escapeHtml\(searchValue\)\+'”/);
  assert.match(admin, /No conversations match these filters on this page/);
  assert.match(admin, /let supportInboxLoadSequence=0/);
  assert.match(admin, /const requestSequence=\+\+supportInboxLoadSequence/);
  assert.match(admin, /if\(requestSequence!==supportInboxLoadSequence\)return/);
  assert.match(admin, /Inbox refresh failed\. Your previous conversation selection is unchanged/);
});

test('support conversation refresh preserves unsent replies and message scroll while ignoring stale thread responses', () => {
  assert.match(admin, /let supportDetailLoadSequence=0/);
  assert.match(admin, /const requestSequence=\+\+supportDetailLoadSequence/);
  assert.match(admin, /if\(requestSequence!==supportDetailLoadSequence\)return/);
  assert.match(admin, /target&&supportState\.current!==id/);
  assert.match(admin, /data-support-message-list/);
  assert.match(admin, /const previousScrollTop=messageList\?\.scrollTop\|\|0/);
  assert.match(admin, /const replyDraft=replyField\?\.value\|\|''/);
  assert.match(admin, /refreshedReply\.value=replyDraft/);
  assert.match(admin, /refreshedList\.scrollTop=previousScrollTop/);
  assert.match(admin, /refreshedReply\.setSelectionRange\(replySelectionStart,replySelectionEnd\)/);
});

// Regression assertions track the current server-side inbox filtering and sorting contract.
