'use strict';

function plainText(value) {
  return String(value || '')
    .replace(/<br\\s*\\/?\\s*>/gi, '\\n')
    .replace(/<\\/(?:p|div|li|h[1-6])\\s*>/gi, '\\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\\r/g, '');
}

function optionValues(description, name) {
  const text = plainText(description);
  const pattern = name === 'Color' ? /(?:^|\\n)\\s*colou?r\\s*:\\s*([^\\n]+)/i : /(?:^|\\n)\\s*size\\s*:\\s*([^\\n]+)/i;
  const match = text.match(pattern);
  if (!match) return [];
  return Array.from(new Set(match[1].split(/[,;|]/).map(value => value.trim()).filter(Boolean)));
}

function displayColor(value) {
  return String(value || '').toLowerCase().replace(/\\b[a-z]/g, letter => letter.toUpperCase());
}
function normalizeAttributeName(value) {
  const key = String(value || '').trim();
  if (/^colou?r$/i.test(key)) return 'Color';
  if (/^size$/i.test(key)) return 'Size';
  return key;
}

function findKnownValue(label, values) {
  const source = String(label || '').toLowerCase();
  return values.slice().sort((a, b) => b.length - a.length).find(value => {
    const escaped = value.toLowerCase().replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&');
    return new RegExp('(^|[^a-z0-9])' + escaped + '(?=$|[^a-z0-9])', 'i').test(source);
  }) || '';
}

function parseCjVariantAttributes(variant, description) {
  const attributes = {};
  const key = variant && variant.variantKey;
  if (key && typeof key === 'object' && !Array.isArray(key)) {
    for (const [name, value] of Object.entries(key)) {
      const normalized = normalizeAttributeName(name);
      if (normalized && value != null && String(value).trim()) attributes[normalized] = String(value).trim();
    }
  } else if (typeof key === 'string') {
    const raw = key.trim();
    let parsedJson = false;
    if (raw.startsWith('{')) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          for (const [name, value] of Object.entries(parsed)) {
            const normalized = normalizeAttributeName(name);
            if (normalized && value != null && String(value).trim()) attributes[normalized] = String(value).trim();
          }
          parsedJson = true;
        }
      } catch {}
    }
    if (!parsedJson) raw.split(/[;,|]+/).forEach(part => {
      const match = part.match(/^\\s*([^:=]+)\\s*[:=]\\s*(.+?)\\s*$/);
      if (match) attributes[normalizeAttributeName(match[1])] = match[2].trim();
    });
  }

  const labels = [variant && variant.variantNameEn, typeof key === 'string' ? key : '', variant && variant.variantSku]
    .filter(Boolean).join(' ');
  if (!attributes.Color) {
    const color = findKnownValue(labels, optionValues(description, 'Color'));
    if (color) attributes.Color = displayColor(color);
  }
  if (!attributes.Size) {
    const standardSizes = ['XXXS', 'XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', 'XXXXL', '5XL', '6XL', '7XL'];
    const size = findKnownValue(labels, optionValues(description, 'Size').concat(standardSizes));
    if (size) attributes.Size = size;
  }

  // CJ frequently encodes apparel combinations as "Colour-Size" in variantKey
  // while leaving variantProperty empty. Preserve the complete colour phrase
  // (e.g. "Flower Gray") instead of relying on a description colour alias.
  if (typeof key === 'string') {
    const standardSizes = ['XXXXL', 'XXXL', 'XXL', 'XXS', 'XXXS', 'XS', 'XL', 'S', 'M', 'L', '5XL', '6XL', '7XL'];
    const suffix = key.trim().match(/^(.+?)[\\s-]+(XXXXL|XXXL|XXL|XXS|XXXS|XS|XL|S|M|L|5XL|6XL|7XL)$/i);
    if (suffix) {
      if (!attributes.Color) attributes.Color = displayColor(suffix[1].trim());
      if (!attributes.Size) attributes.Size = suffix[2].toUpperCase();
    }
  }
  return attributes;
}

function stripVariantOptionLines(description, hasSelectableVariants) {
  const source = String(description || '');
  if (!hasSelectableVariants) return source;
  return source
    .replace(/<br\\s*\\/?\\s*>\\s*(?:colou?r|size)\\s*:\\s*[^<]*(?=<br\\s*\\/?\\s*>|<\\/p\\s*>|$)/gi, '')
    .replace(/(^|\\n)\\s*(?:colou?r|size)\\s*:\\s*[^\\n]*/gi, '$1');
}

module.exports = { parseCjVariantAttributes, optionValues, stripVariantOptionLines, plainText };
