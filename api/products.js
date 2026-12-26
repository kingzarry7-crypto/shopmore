const {json,supa,SUPABASE_URL,SERVICE_KEY}=require('./_supabase');
const crypto = require('node:crypto');
function rewriteProductImageUrl(value) {
  const raw = String(value == null ? '' : value).trim();
  if (!raw) return raw;
  try {
    const source = new URL(raw);
    const configured = new URL(SUPABASE_URL);
    const isShopMoreStorage = source.origin === configured.origin &&
      /^\/storage\/v1\/(?:object|render\/image)\/public\/product-images\//.test(source.pathname);
    const isCjDomain = source.hostname === 'cjdropshipping.com' || source.hostname.endsWith('.cjdropshipping.com');
    const isCjImage = source.protocol === 'https:' && source.hostname === 'cf.cjdropshipping.com' &&
      !source.username && !source.password && !source.port && /^\/[A-Za-z0-9_./%-]+$/.test(source.pathname);
    if (isCjDomain && !isCjImage) return '';
    if (!isShopMoreStorage && !isCjImage) return raw;
    const key = isShopMoreStorage
      ? Buffer.from(source.pathname + source.search, 'utf8').toString('base64url')
      : 'img_' + encryptCjImageUrl(source.toString());
    return 'https://shopmore.best/images/' + key;
  } catch { return raw; }
}


function encryptCjImageUrl(value) {
  if (!SERVICE_KEY) return '';
  const key = crypto.createHash('sha256').update(SERVICE_KEY).update('|shopmore-cj-image-proxy-v1').digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(String(value), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
}

function rewritePublicSupplierText(value) {
  return String(value == null ? '' : value)
    .replace(/\bCJ\s*[- ]?dropshipping\b/gi, 'ShopMore')
    .replace(/\bCJ\b(?=\s*(?:supplier|warehouse|product))/gi, 'ShopMore')
    // Remove standalone supplier branding too, including variant choices.
    .replace(/\bCJ\b/gi, '')
    .replace(/\bdrop\s*[- ]?shipping\b/gi, '')
    .replace(/\b(?:[a-z0-9-]+\.)*cjdropshipping\.com\b/gi, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function rewritePublicTextTree(value) {
  if (typeof value === 'string') return rewritePublicSupplierText(value);
  if (Array.isArray(value)) return value.map(rewritePublicTextTree);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, rewritePublicTextTree(item)]));
  }
  return value;
}

function rewriteSupplierImageReferences(value) {
  return String(value == null ? '' : value).replace(/https:\/\/cf\.cjdropshipping\.com\/[^\s"'<>()[\]]+/gi, url => {
    const clean = url.replace(/[),.;]+$/, '');
    return rewriteProductImageUrl(clean) + url.slice(clean.length);
  }).replace(/https?:\/\/(?:[a-z0-9-]+\.)*cjdropshipping\.com[^\s"'<>]*/gi, '');
}

function rewriteProductImages(product) {
  const images = Array.isArray(product.images) ? product.images.map(rewriteProductImageUrl) : product.images;
  const variants = Array.isArray(product.variants) ? product.variants.map(variant => ({
    ...variant,
    title: rewritePublicSupplierText(variant.title),
    sku: rewritePublicSupplierText(variant.sku),
    attributes: rewritePublicTextTree(variant.attributes),
    image_url: rewriteProductImageUrl(variant.image_url)
  })) : product.variants;
  return {
    ...product,
    title: rewritePublicSupplierText(product.title),
    brand: rewritePublicSupplierText(product.brand),
    category: rewritePublicSupplierText(product.category),
    badge: rewritePublicSupplierText(product.badge),
    shipping_origin: rewritePublicSupplierText(product.shipping_origin),
    options: rewritePublicTextTree(product.options),
    colors: rewritePublicTextTree(product.colors),
    description: rewritePublicSupplierText(rewriteSupplierImageReferences(product.description)),
    image_url: rewriteProductImageUrl(product.image_url),
    ...(Array.isArray(images) ? { images } : {}),
    ...(Array.isArray(variants) ? { variants } : {})
  };
}

const { mapShopMoreCategory } = require('../lib/suppliers/shopmore-categories');
const { normalizeSupplierProductDescription } = require('../lib/suppliers/product-description');
function aggregateProductSales(products, orders) {
  const counts = new Map();
  (Array.isArray(orders) ? orders : []).forEach(order => {
    if (!order || order.payment_status !== 'paid' ||
        ['cancelled', 'failed', 'refunded'].includes(String(order.status || '').toLowerCase())) return;
    (Array.isArray(order.order_items) ? order.order_items : []).forEach(item => {
      const id = String(item && item.product_id || '');
      const quantity = Number(item && item.quantity);
      if (!id || !Number.isSafeInteger(quantity) || quantity <= 0) return;
      counts.set(id, (counts.get(id) || 0) + quantity);
    });
  });
  return (Array.isArray(products) ? products : []).map(product => {
    const { manual_sales_count, ...publicProduct } = product || {};
    return { ...publicProduct, sales_count: counts.get(String(product.id)) || 0 };
  });
}

function deduplicateProductsByTitle(products) {
  const seen = new Set();
  return (Array.isArray(products) ? products : []).filter(product => {
    const title = String(product && product.title || '')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
    if (!title) return true;
    if (seen.has(title)) return false;
    seen.add(title);
    return true;
  });
}

module.exports=async function handler(req,res){
  if(req.method!=='GET')return json(res,405,{error:'Method not allowed'});
  // Short shared caching reduces repeated catalogue reads and tolerates brief database interruptions.
  if(typeof res.setHeader==='function')res.setHeader('Cache-Control', 'public, max-age=15, s-maxage=30, stale-while-revalidate=120');
  try{
    const r=await supa('/rest/v1/products?select=id,slug,title,category,brand,price,old_price,rating,reviews,badge,description,options,colors,image_url,images,stock,created_at,seller_id,shipping_origin,estimated_delivery_days,product_delivery_fee,size_chart&active=eq.true&order=created_at.desc',{},true);
    if(!r.ok)throw new Error('Product database unavailable');
    let products=(await r.json()).map(product=>{const description=normalizeSupplierProductDescription(product.description);return rewriteProductImages({...product,description,category:mapShopMoreCategory(product.category,product.title,description)});});
    const supplierProducts=products.filter(product=>product.seller_id);
    if(supplierProducts.length){
      const listingIds=supplierProducts.map(product=>String(product.id)).filter(id=>/^[0-9a-f-]{36}$/i.test(id));
      const supplierIds=[...new Set(supplierProducts.map(product=>String(product.seller_id)).filter(id=>/^[0-9a-f-]{36}$/i.test(id)))];
      let approvedListings=[],eligibleSuppliers=[];
      if(listingIds.length&&supplierIds.length){
        const [listingResponse,supplierResponse]=await Promise.all([
          supa('/rest/v1/supplier_product_listings?select=id,supplier_id,status,retail_price&id=in.('+encodeURIComponent(listingIds.join(','))+')',{},true),
          supa('/rest/v1/seller_accounts?select=user_id,verification_status,seller_status,subscription_status,current_period_end&user_id=in.('+encodeURIComponent(supplierIds.join(','))+')',{},true)
        ]);
        if(listingResponse.ok)approvedListings=await listingResponse.json();
        if(supplierResponse.ok)eligibleSuppliers=await supplierResponse.json();
      }
      const listingsById=new Map(approvedListings.map(listing=>[String(listing.id),listing]));
      const suppliersById=new Map(eligibleSuppliers.map(supplier=>[String(supplier.user_id),supplier]));
      const now=Date.now();
      products=products.filter(product=>{
        if(!product.seller_id)return true;
        const listing=listingsById.get(String(product.id));
        const supplier=suppliersById.get(String(product.seller_id));
        return Boolean(listing&&listing.supplier_id===product.seller_id&&listing.status==='approved'&&Number(listing.retail_price)===Number(product.price)&&supplier&&supplier.verification_status==='verified'&&supplier.seller_status==='active'&&supplier.subscription_status==='active'&&Date.parse(supplier.current_period_end)>now);
      });
    }

    // Products are newest-first: retain the newest active listing for each normalized title.
    products=deduplicateProductsByTitle(products);
    products=products.map(({seller_id,...product})=>product);

    // Product variants and sales enrichment are independent. Fetch concurrently
    // so a slow reporting query cannot delay the whole product catalogue.
    let variants=[],orders=null,promotions=[];
    if(products.length){
      const ids=products.map(product=>String(product.id)).map(id=>'"'+id.replace(/"/g,'')+'"').join(',');
      // Run optional enrichment queries together so promotions do not add a
      // second network round-trip after variants and sales have completed.
      const [variantsResult,salesResult,promotionsResult]=await Promise.allSettled([
        supa('/rest/v1/product_variants?select=id,product_id,sku,attributes,price,stock,old_price,low_stock_threshold,active,sort_order,image_url&product_id=in.('+encodeURIComponent(ids)+')&order=sort_order.asc',{},true),
        supa('/rest/v1/orders?select=payment_status,status,order_items(product_id,quantity)&payment_status=eq.paid&status=not.in.(cancelled,failed,refunded)&limit=10000',{},true),
        supa('/rest/v1/promotions?select=id,name,description,discount_type,discount_value,scope,categories,product_ids,minimum_subtotal,maximum_discount,priority,starts_at,ends_at,active&active=eq.true&order=priority.desc,created_at.asc&limit=100',{},true)
      ]);
      if(variantsResult.status==='fulfilled'&&variantsResult.value.ok)variants=await variantsResult.value.json();
      else console.error('ShopMore product variants unavailable:',variantsResult.status==='fulfilled'?variantsResult.value.status:variantsResult.reason);
      if(salesResult.status==='fulfilled'&&salesResult.value.ok)orders=await salesResult.value.json();
      else console.warn('ShopMore product sales ranking unavailable:',salesResult.status==='fulfilled'?salesResult.value.status:salesResult.reason);
      if(promotionsResult.status==='fulfilled'&&promotionsResult.value.ok)promotions=await promotionsResult.value.json();
      else console.warn('ShopMore active promotions unavailable:',promotionsResult.status==='fulfilled'?promotionsResult.value.status:promotionsResult.reason);
      const byProduct=new Map();
      (Array.isArray(variants)?variants:[]).forEach(variant=>{const list=byProduct.get(variant.product_id)||[];list.push(variant);byProduct.set(variant.product_id,list)});
      products.forEach(product=>{
        product.variants=byProduct.get(product.id)||[];
        product.variants=product.variants.map(variant=>({
          ...variant,
          title:rewritePublicSupplierText(variant.title),
          sku:rewritePublicSupplierText(variant.sku),
          attributes:rewritePublicTextTree(variant.attributes),
          image_url:rewriteProductImageUrl(variant.image_url)
        }));
      });
    }
    const now=Date.now();
    const activePromotions=(Array.isArray(promotions)?promotions:[]).filter(p=>p&&p.active===true&&(!p.starts_at||Date.parse(p.starts_at)<=now)&&(!p.ends_at||Date.parse(p.ends_at)>now));
    const withPromotions=products.map(product=>{
      const matching=activePromotions.filter(p=>
        p.scope==='all'||
        (p.scope==='category'&&Array.isArray(p.categories)&&p.categories.includes(String(product.category||'')))||
        (p.scope==='products'&&Array.isArray(p.product_ids)&&p.product_ids.map(String).includes(String(product.id)))
      );
      return {...product,promotions:matching};
    });
    const withSales=orders===null
      ? withPromotions.map(product=>({...product,sales_count:null}))
      : aggregateProductSales(withPromotions,orders);
    let gadgetSpotlight={enabled:true,product_ids:null};
    try{
      const spotlightResult=await supa('/rest/v1/store_settings?id=eq.1&select=gadget_spotlight_enabled,gadget_spotlight_product_ids',{},true);
      if(spotlightResult.ok){const row=(await spotlightResult.json())[0]||{};gadgetSpotlight={enabled:row.gadget_spotlight_enabled!==false,product_ids:Array.isArray(row.gadget_spotlight_product_ids)?row.gadget_spotlight_product_ids.map(String):null};}
    }catch(spotlightError){console.warn('ShopMore Gadget Spotlight settings unavailable:',spotlightError.message);}
    return json(res,200,{products:withSales,gadgetSpotlight});
  }catch(e){ console.error('ShopMore product catalog request failed:', e && e.message ? e.message : e); return json(res,503,{error:e.message||'Product database unavailable'}); }
};

module.exports.aggregateProductSales = aggregateProductSales;
module.exports.deduplicateProductsByTitle = deduplicateProductsByTitle;
module.exports.rewriteProductImageUrl = rewriteProductImageUrl;
module.exports.rewriteProductImages = rewriteProductImages;
module.exports.rewritePublicSupplierText = rewritePublicSupplierText;
module.exports.rewriteSupplierImageReferences = rewriteSupplierImageReferences;
module.exports.rewritePublicTextTree = rewritePublicTextTree;
