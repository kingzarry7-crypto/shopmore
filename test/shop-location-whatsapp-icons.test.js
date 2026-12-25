const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('contact page and footer show the complete physical shop address', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  const address = 'Shop 20, Egbu/Naze Road, opposite Gold Hotel Exclusive, before Kendesmond Plaza, Owerri North, Imo State, Nigeria';
  assert.ok(html.includes(address));
  assert.ok(html.includes('Get directions to our shop'));
  assert.ok(html.includes('function contact(){'));
  assert.ok(html.includes('class="shopmore-location-icon"'));
  assert.ok(html.includes('www.google.com/maps/search/?api=1&query='));
});

test('WhatsApp icon is applied to every WhatsApp chat link rendered in storefront views', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  assert.ok(html.includes('function decorateWhatsAppActions()'));
  assert.ok(html.includes('a[href*="wa.me"]'));
  assert.ok(html.includes('a[href*="api.whatsapp.com"]'));
  assert.ok(html.includes('a[href*="whatsapp.com/send"]'));
  assert.ok(html.includes('node.insertAdjacentHTML("afterbegin",icon+" ")'));
  assert.ok(html.includes('decorateWhatsAppActions();'));
});

test('support chat WhatsApp action includes its own accessible icon', () => {
  const js = fs.readFileSync('support-chat.js', 'utf8');
  const css = fs.readFileSync('support-chat.css', 'utf8');
  const html = fs.readFileSync('index.html', 'utf8');
  assert.ok(js.includes('id="sm-chat-whatsapp"><span class="sm-chat-whatsapp-icon"'));
  assert.ok(js.includes('viewBox="0 0 32 32"'));
  assert.ok(js.includes('fill="#25D366"'));
  assert.ok(js.includes('fill="#fff"'));
  assert.ok(css.includes('color:#111827!important'));
  assert.ok(css.includes('background-color:#fff!important'));
  assert.ok(css.includes('-webkit-text-fill-color:#111827!important'));
  assert.ok(html.includes('support-chat.css?v=20261225-whatsapp-white-black-v2'));
  assert.ok(css.includes('.sm-chat-whatsapp-icon'));
});

test('WhatsApp destinations retain the existing ShopMore support number', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  const js = fs.readFileSync('support-chat.js', 'utf8');
  assert.ok(html.includes('wa.me/2349034832649'));
  assert.ok(js.includes('state.settings.whatsapp_number'));
});
