'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseCjVariantAttributes,
  optionValues,
  stripVariantOptionLines
} = require('../lib/suppliers/cjdropshipping-variants');

const description = '<p><b>Product information:</b><br/>Color: red, black, khaki, Army Green, dark blue, gray<br/> Size: S,M,L,XL,XXL,XXL,XXXXL,5XL<br/> Version: Loose</p>';

test('CJ parser extracts distinct colour and size values from product information', () => {
  assert.deepEqual(optionValues(description, 'Color'), ['red', 'black', 'khaki', 'Army Green', 'dark blue', 'gray']);
  assert.deepEqual(optionValues(description, 'Size'), ['S', 'M', 'L', 'XL', 'XXL', 'XXXXL', '5XL']);
});

test('CJ parser separates compound variant labels into selectable colour and size attributes', () => {
  assert.deepEqual(parseCjVariantAttributes({ variantNameEn: 'Army Green-XXL' }, description), {
    Color: 'Army Green', Size: 'XXL'
  });
  assert.deepEqual(parseCjVariantAttributes({ variantNameEn: 'Dark Blue / 5XL' }, description), {
    Color: 'dark blue', Size: '5XL'
  });
  assert.deepEqual(parseCjVariantAttributes({ variantKey: { Colour: 'Red', Size: 'M' } }, description), {
    Color: 'Red', Size: 'M'
  });
});

test('CJ parser does not guess values outside the supplier description', () => {
  assert.deepEqual(parseCjVariantAttributes({ variantNameEn: 'Purple-6XL' }, description), {});
});

test('variant description cleanup removes only duplicated colour and size lines', () => {
  const cleaned = stripVariantOptionLines(description, true);
  assert.doesNotMatch(cleaned, /Color:\s*red/i);
  assert.doesNotMatch(cleaned, /Size:\s*S,M/i);
  assert.match(cleaned, /Version: Loose/);
  assert.match(stripVariantOptionLines(description, false), /Color:\s*red/i);
});
