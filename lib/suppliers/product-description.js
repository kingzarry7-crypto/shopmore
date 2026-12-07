'use strict';

function normalizeSupplierProductDescription(input) {
  let source = String(input || '');
  source = source.replace(/\\+(?=<\/?[a-z])/gi, '');
  source = source.replace(/\\(?=&(?:amp;)?(?:lt|gt|quot|nbsp|#(?:x[0-9a-f]+|\d+)|apos);)/gi, '');
  source = source.replace(/\\(["'*])/g, '$1');
  for (let pass = 0; pass < 3; pass += 1) {
    source = source.replace(/&amp;(lt|gt|quot|nbsp);/gi, '&$1;');
    source = source
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#0*39;|&apos;/gi, "'");
  }
  source = source.replace(
    /(\bsrc\s*=\s*)(["'])\s*\[?(https:\/\/[^"'\]\s)]+)\]?\(https:\/\/[^)]+\)\s*\2/gi,
    '$1"$3"'
  );
  return source;
}

module.exports = { normalizeSupplierProductDescription };
