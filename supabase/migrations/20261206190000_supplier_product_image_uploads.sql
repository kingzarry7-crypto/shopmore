-- Allow authenticated ShopMore suppliers to upload product photos into their own folder.
-- Product media remains separate from the private supplier listing records.
drop policy if exists supplier_product_images_insert on storage.objects;
create policy supplier_product_images_insert
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = 'suppliers'
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and coalesce((metadata->>'size')::bigint, 0) between 1 and 5242880
    and lower(coalesce(metadata->>'mimetype','')) in ('image/jpeg','image/png','image/webp','image/avif')
    and exists (
      select 1 from public.seller_accounts sa
      where sa.user_id = (select auth.uid())
    )
  );

drop policy if exists supplier_product_images_delete on storage.objects;
create policy supplier_product_images_delete
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = 'suppliers'
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and exists (
      select 1 from public.seller_accounts sa
      where sa.user_id = (select auth.uid())
    )
  );
