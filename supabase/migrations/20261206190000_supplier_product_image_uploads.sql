-- Keep supplier media uploads scoped to each signed-in supplier.
-- The helper reads supplier-account state without granting clients table access.
create or replace function private.is_shopmore_supplier()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.seller_accounts
    where user_id = (select auth.uid())
  );
$$;

revoke all on function private.is_shopmore_supplier() from public, anon;
grant usage on schema private to authenticated, service_role;
grant execute on function private.is_shopmore_supplier() to authenticated, service_role;

drop policy if exists supplier_product_images_insert on storage.objects;
create policy supplier_product_images_insert
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = 'suppliers'
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and coalesce((metadata->>'size')::bigint, 0) between 1 and 5242880
    and lower(coalesce(metadata->>'mimetype','')) in ('image/jpeg','image/png','image/webp','image/avif')
    and private.is_shopmore_supplier()
  );

drop policy if exists supplier_product_images_delete on storage.objects;
create policy supplier_product_images_delete
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = 'suppliers'
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and private.is_shopmore_supplier()
  );
