-- Customer preferences are stored on the existing customer-owned profile row.
-- The server API authenticates the Supabase user before using its service key to update only that user's id.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS preferences jsonb NOT NULL
  DEFAULT '{"orderUpdates": true, "country": "NG", "language": "en", "currency": "NGN"}'::jsonb;

COMMENT ON COLUMN public.profiles.preferences IS
  'Customer-owned storefront preferences. Mutations are performed through the authenticated ShopMore API.';
