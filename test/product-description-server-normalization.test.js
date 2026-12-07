'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeSupplierProductDescription } = require('../lib/suppliers/product-description');

test('public product descriptions normalize the exact escaped CJ Deal of the Day payload', () => {
  const slash = String.fromCharCode(92);
  const imageUrl = 'https://cf.cjdropshipping.com/17182368/2406130734050321600.jpg';
  const source = [
    slash + '<p>' + slash + '<b>Overview:' + slash + '</b>' + slash + '<br/>' + slash + '</p>',
    slash + '<p>Face import instrument' + slash + '<br/>IPL Rejuvenation/Sonic Vibration' + slash + '</p>',
    '<img src="[' + imageUrl + '](' + imageUrl + ')" style="max-width:100%;"/>',
    slash + '<p>Color classification:' + slash + '&nbsp; English' + slash + '</p>',
    slash + '<p>Product size: 162mm' + slash + '*16.2mm' + slash + '</p>',
    '&amp;lt;p&amp;gt;Packing list:&amp;lt;/p&amp;gt;'
  ].join('');

  const result = normalizeSupplierProductDescription(source);

  assert.ok(result.includes('<p><b>Overview:</b><br/></p>'));
  assert.ok(result.includes('<p>Face import instrument<br/>IPL Rejuvenation/Sonic Vibration</p>'));
  assert.ok(result.includes('src="' + imageUrl + '"'));
  assert.ok(result.includes('<p>Color classification:&nbsp; English</p>'));
  assert.ok(result.includes('<p>Product size: 162mm*16.2mm</p>'));
  assert.ok(result.includes('<p>Packing list:</p>'));
  assert.ok(!result.includes(slash + '<'));
  assert.ok(!result.includes(slash + '&nbsp;'));
  assert.ok(!result.includes('](' + imageUrl + ')'));
});
