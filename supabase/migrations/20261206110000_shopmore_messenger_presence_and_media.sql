-- Messenger presence and rich media attachments for ShopMore customer support.
alter table public.support_settings
  add column if not exists admin_online boolean not null default false,
  add column if not exists admin_last_seen_at timestamptz;

update storage.buckets
set file_size_limit=5242880,
    allowed_mime_types=array[
      'image/jpeg','image/png','image/webp',
      'video/mp4','video/webm',
      'audio/mpeg','audio/mp4','audio/webm',
      'application/pdf'
    ]
where id='support-attachments';
