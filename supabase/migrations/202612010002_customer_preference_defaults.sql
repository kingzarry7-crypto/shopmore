-- Add the current customer preference keys to the existing JSONB profile preferences.
-- No separate customer_preferences table or per-preference columns are used by ShopMore.
ALTER TABLE public.profiles
  ALTER COLUMN preferences SET DEFAULT
  '{"orderUpdates": true, "chatMessages": true, "activitySharing": false, "avatarSharing": false, "country": "NG", "language": "en", "currency": "NGN"}'::jsonb;

UPDATE public.profiles
SET preferences = COALESCE(preferences, '{}'::jsonb)
  || jsonb_build_object(
    'orderUpdates', CASE
      WHEN preferences->'orderUpdates' IS NULL OR preferences->'orderUpdates' = 'null'::jsonb THEN 'true'::jsonb
      ELSE preferences->'orderUpdates' END,
    'chatMessages', CASE
      WHEN preferences->'chatMessages' IS NULL OR preferences->'chatMessages' = 'null'::jsonb THEN 'true'::jsonb
      ELSE preferences->'chatMessages' END,
    'activitySharing', CASE
      WHEN preferences->'activitySharing' IS NULL OR preferences->'activitySharing' = 'null'::jsonb THEN 'false'::jsonb
      ELSE preferences->'activitySharing' END,
    'avatarSharing', CASE
      WHEN preferences->'avatarSharing' IS NULL OR preferences->'avatarSharing' = 'null'::jsonb THEN 'false'::jsonb
      ELSE preferences->'avatarSharing' END,
    'country', CASE
      WHEN preferences->'country' IS NULL OR preferences->'country' = 'null'::jsonb THEN '"NG"'::jsonb
      ELSE preferences->'country' END,
    'language', CASE
      WHEN preferences->'language' IS NULL OR preferences->'language' = 'null'::jsonb THEN '"en"'::jsonb
      ELSE preferences->'language' END,
    'currency', CASE
      WHEN preferences->'currency' IS NULL OR preferences->'currency' = 'null'::jsonb THEN '"NGN"'::jsonb
      ELSE preferences->'currency' END
  )
WHERE preferences IS NULL
   OR NOT (preferences ? 'orderUpdates'
       AND preferences ? 'chatMessages'
       AND preferences ? 'activitySharing'
       AND preferences ? 'avatarSharing'
       AND preferences ? 'country'
       AND preferences ? 'language'
       AND preferences ? 'currency');
