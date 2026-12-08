-- Exercises supplier review -> retail publication, eligibility takedowns and stock synchronization.
begin;
insert into public.profiles(id,role) values
 ('30000000-0000-4000-8000-000000000001','customer'),
 ('30000000-0000-4000-8000-000000000002','admin');
insert into public.seller_accounts(user_id,business_name) values
 ('30000000-0000-4000-8000-000000000001','Integration Supplier');

-- The retail-price wrapper requires a price on submission and preserves the wholesale tier API.
select public.save_supplier_product_listing_with_retail_price(
 '30000000-0000-4000-8000-000000000001',null,
 'Integration product','A sufficiently long product description','Accessories','Test Brand','SKU-1',
 'https://example.test/product.jpg','["https://example.test/product-2.jpg"]'::jsonb,
 2,20,15000,'[{"minimum_quantity":2,"unit_price":12000}]'::jsonb,'submit'
);
do $$ declare v_listing uuid;
begin
 select id into v_listing from public.supplier_product_listings where supplier_id='30000000-0000-4000-8000-000000000001';
 if not exists(select 1 from public.supplier_product_listings where id=v_listing and status='pending' and retail_price=15000) then
  raise exception 'SUPPLIER_SUBMISSION_OR_RETAIL_PRICE_FAILED';
 end if;
 if exists(select 1 from public.products where id=v_listing::text) then
  raise exception 'UNAPPROVED_LISTING_LEAKED_TO_STOREFRONT';
 end if;
 perform public.admin_review_supplier_product_listing(v_listing,'30000000-0000-4000-8000-000000000002','start_review','');
 perform public.admin_review_supplier_product_listing(v_listing,'30000000-0000-4000-8000-000000000002','approve','');
 if not exists(select 1 from public.products where id=v_listing::text and active=true and price=15000 and stock=20 and seller_id='30000000-0000-4000-8000-000000000001') then
  raise exception 'APPROVED_LISTING_NOT_PUBLISHED';
 end if;
 -- Storefront stock changes must flow back to the supplier catalogue.
 update public.products set stock=7 where id=v_listing::text;
 if not exists(select 1 from public.supplier_product_listings where id=v_listing and available_quantity=7) then
  raise exception 'STOREFRONT_STOCK_NOT_SYNCED_TO_LISTING';
 end if;
 -- Catalogue quantity changes must flow to the storefront.
 update public.supplier_product_listings set available_quantity=5 where id=v_listing;
 if not exists(select 1 from public.products where id=v_listing::text and stock=5) then
  raise exception 'LISTING_STOCK_NOT_SYNCED_TO_STOREFRONT';
 end if;
 -- Supplier eligibility changes must immediately hide published products.
 update public.seller_accounts set verification_status='pending' where user_id='30000000-0000-4000-8000-000000000001';
 if exists(select 1 from public.products where id=v_listing::text and active=true) then
  raise exception 'INELIGIBLE_SUPPLIER_PRODUCT_REMAINS_ACTIVE';
 end if;
 -- Restoring eligibility republishes an approved listing with positive stock.
 update public.seller_accounts set verification_status='verified' where user_id='30000000-0000-4000-8000-000000000001';
 if not exists(select 1 from public.products where id=v_listing::text and active=true and stock=5) then
  raise exception 'ELIGIBLE_SUPPLIER_PRODUCT_NOT_RESTORED';
 end if;
 -- Zero stock and suspension each remove the retail product from active catalogue.
 update public.supplier_product_listings set available_quantity=0 where id=v_listing;
 if exists(select 1 from public.products where id=v_listing::text and active=true) then
  raise exception 'ZERO_STOCK_PRODUCT_REMAINS_ACTIVE';
 end if;
 update public.supplier_product_listings set available_quantity=5 where id=v_listing;
 perform public.admin_review_supplier_product_listing(v_listing,'30000000-0000-4000-8000-000000000002','suspend','Policy review');
 if exists(select 1 from public.products where id=v_listing::text and active=true) then
  raise exception 'SUSPENDED_LISTING_REMAINS_ACTIVE';
 end if;
end $$;
rollback;
