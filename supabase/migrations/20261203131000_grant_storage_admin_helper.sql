-- Supabase Storage evaluates storage.objects RLS through its internal
-- database role. That role must be able to invoke the allowlist helper used
-- by product-images and hero-banners policies.
grant usage on schema private to supabase_storage_admin;
grant execute on function private.is_admin() to supabase_storage_admin;
