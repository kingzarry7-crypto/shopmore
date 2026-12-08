const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('customer account shows a compact local-time greeting above the customer name', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /var greetingHour=new Date\(\)\.getHours\(\)/);
  assert.match(html, /greetingHour>=5&&greetingHour<12\?"Good morning,":greetingHour>=12&&greetingHour<17\?"Good afternoon,":greetingHour>=17&&greetingHour<21\?"Good evening,":"Good night,"/);
  assert.match(html, /<span class="sm-account-welcome">WELCOME BACK<\/span><span class="sm-account-time-greeting">[\s\S]*?<h1>'\+esc\(fullName\|\|firstName\)/);
  assert.match(html, /#app \.sm-account-time-greeting\{font-size:14px;line-height:1\.2/);
});
