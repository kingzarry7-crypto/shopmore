'use strict';

const SHOPMORE_CATEGORIES = Object.freeze([
  'Fashion', 'Electronics', 'Home', 'Beauty', 'Grocery', 'Sports & Fitness',
  'Phones & Accessories', 'Baby & Kids', 'Toys & Games', 'Automotive',
  'Kitchen & Dining', 'Books & Stationery', 'Health & Personal Care'
]);

function normalize(value) {
  return String(value || '').toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function mapShopMoreCategory(sourceCategory, title, description) {
  const source = normalize(sourceCategory);
  const productText = normalize([title, description].filter(Boolean).join(' '));
  const all = source + ' ' + productText;

  const exact = SHOPMORE_CATEGORIES.find(category => normalize(category) === source);
  if (exact) return exact;

  // Keep broad supplier taxonomy labels aligned with the existing storefront categories.
  if (/\b(fashion|apparel|clothing|garment|footwear|shoes|sneakers|handbag|fashion accessory)\b/.test(source)) return 'Fashion';
  if (/\b(phones?|smartphones?|mobile phones?|tablets?|phone accessories|mobile accessories|chargers?|power banks?|phone cases?|screen protectors?|phone cables?)\b/.test(source)) return 'Phones & Accessories';
  if (/\b(electronics?|electrical|audio|video|computers?|laptops?|headphones?|earphones?|earbuds?|bluetooth|speakers?|televisions?|tv|camera|gadgets?)\b/.test(source)) return 'Electronics';
  if (source === 'accessories' || /\baccessories\b/.test(source)) return 'Phones & Accessories';
  if (/\b(home appliances?|furniture|home decor|home and living|bedding|bathroom|lighting|storage|garden|tools?)\b/.test(source)) return 'Home';
  if (/\b(beauty|cosmetics?|makeup|skin care|skincare|hair care|fragrance|perfume)\b/.test(source)) return 'Beauty';
  if (/\b(groceries|grocery|food|beverages?|drinks|snacks|pantry)\b/.test(source)) return 'Grocery';
  if (/\b(sports?|fitness|gym|exercise|outdoor recreation)\b/.test(source)) return 'Sports & Fitness';
  if (/\b(baby|infant|toddler|kids|children|maternity)\b/.test(source)) return 'Baby & Kids';
  if (/\b(toys?|games?|gaming|puzzles?)\b/.test(source)) return 'Toys & Games';
  if (/\b(automotive|car parts?|motorcycle|vehicle|auto accessories)\b/.test(source)) return 'Automotive';
  if (/\b(kitchen|dining|cookware|tableware|utensils)\b/.test(source)) return 'Kitchen & Dining';
  if (/\b(books?|stationery|office supplies|writing supplies)\b/.test(source)) return 'Books & Stationery';
  if (/\b(health|personal care|medical|wellness|oral care|hygiene)\b/.test(source)) return 'Health & Personal Care';

  // Use explicit product names where the supplier taxonomy is vague or missing.
  if (/\b(phone|smartphone|tablet|charger|power bank|phone case|screen protector)\b/.test(productText)) return 'Phones & Accessories';
  if (/\b(earbuds?|earphones?|headphones?|bluetooth|speaker|television|smart tv|laptop|computer|camera|electrical|electronic)\b/.test(productText)) return 'Electronics';
  if (/\b(dress|shirt|trousers|jeans|shoes|sneakers|handbag|jacket|fashion)\b/.test(productText)) return 'Fashion';
  if (/\b(makeup|lipstick|skincare|perfume|hair oil|beauty)\b/.test(productText)) return 'Beauty';
  if (/\b(grocery|rice|noodles|snack|beverage|food item)\b/.test(productText)) return 'Grocery';
  if (/\b(baby|kids|children|diaper|toy|doll|puzzle|board game)\b/.test(productText)) return /\b(toy|doll|puzzle|game)\b/.test(productText) ? 'Toys & Games' : 'Baby & Kids';
  if (/\b(car|automotive|motorcycle|vehicle|tyre|tire)\b/.test(productText)) return 'Automotive';
  if (/\b(kitchen|cookware|plate|cutlery|dining)\b/.test(productText)) return 'Kitchen & Dining';
  if (/\b(book|notebook|pen|stationery)\b/.test(productText)) return 'Books & Stationery';
  if (/\b(health|personal care|toothbrush|soap|sanitizer)\b/.test(productText)) return 'Health & Personal Care';
  if (/\b(furniture|sofa|bedding|curtain|home|lamp|home appliance)\b/.test(productText)) return 'Home';

  return 'Home';
}

module.exports = { SHOPMORE_CATEGORIES, mapShopMoreCategory };
