const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('contact support page includes the official WhatsApp chat link and displayed phone number', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  const start = html.indexOf('function contact()');
  const end = html.indexOf('function notFound()', start);
  const contact = html.slice(start, end);
  assert.ok(contact.includes('https://wa.me/2349121392118'));
  assert.ok(contact.includes('09121392118'));
  assert.ok(contact.includes('Chat on WhatsApp'));
  assert.ok(contact.includes('rel="noopener noreferrer"'));
});
