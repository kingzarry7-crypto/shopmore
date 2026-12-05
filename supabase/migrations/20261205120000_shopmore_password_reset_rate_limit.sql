-- Shared rate limits for customer password-reset emails.
-- Only keyed HMAC digests are stored; raw email addresses and IPs are never persisted.
create table if not exists public.shopmore_password_reset_limits (
  bucket text not null check (bucket in ('email', 'ip')),
  subject_hash text not null check (subject_hash ~ '^[0-9a-f]{64}$'),
  request_count integer not null check (request_count > 0),
  expires_at timestamptz not null,
  primary key (bucket, subject_hash)
);

create index if not exists shopmore_password_reset_limits_expiry_idx
  on public.shopmore_password_reset_limits (expires_at);

alter table public.shopmore_password_reset_limits enable row level security;
revoke all on table public.shopmore_password_reset_limits from public, anon, authenticated;
grant all on table public.shopmore_password_reset_limits to service_role;

create or replace function public.consume_shopmore_password_reset_limit(
  p_email_hash text,
  p_ip_hash text
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_email_lock bigint;
  v_ip_lock bigint;
begin
  if p_email_hash is null or p_email_hash !~ '^[0-9a-f]{64}$'
     or p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid password-reset rate-limit key';
  end if;

  v_email_lock := hashtextextended('shopmore-password-reset:email:' || p_email_hash, 0);
  v_ip_lock := hashtextextended('shopmore-password-reset:ip:' || p_ip_hash, 0);
  if v_email_lock < v_ip_lock then
    perform pg_advisory_xact_lock(v_email_lock);
    if v_email_lock <> v_ip_lock then perform pg_advisory_xact_lock(v_ip_lock); end if;
  else
    perform pg_advisory_xact_lock(v_ip_lock);
    if v_email_lock <> v_ip_lock then perform pg_advisory_xact_lock(v_email_lock); end if;
  end if;

  delete from public.shopmore_password_reset_limits
  where ctid in (
    select ctid from public.shopmore_password_reset_limits
    where expires_at <= v_now order by expires_at limit 100
  );

  if exists (
    select 1 from public.shopmore_password_reset_limits
    where bucket = 'email' and subject_hash = p_email_hash and expires_at > v_now
  ) then return false; end if;

  if exists (
    select 1 from public.shopmore_password_reset_limits
    where bucket = 'ip' and subject_hash = p_ip_hash
      and expires_at > v_now and request_count >= 10
  ) then return false; end if;

  insert into public.shopmore_password_reset_limits (bucket, subject_hash, request_count, expires_at)
  values ('email', p_email_hash, 1, v_now + interval '60 seconds')
  on conflict (bucket, subject_hash) do update
    set request_count = 1, expires_at = excluded.expires_at;

  insert into public.shopmore_password_reset_limits (bucket, subject_hash, request_count, expires_at)
  values ('ip', p_ip_hash, 1, v_now + interval '1 hour')
  on conflict (bucket, subject_hash) do update
    set request_count = case when public.shopmore_password_reset_limits.expires_at <= v_now
      then 1 else public.shopmore_password_reset_limits.request_count + 1 end,
        expires_at = case when public.shopmore_password_reset_limits.expires_at <= v_now
      then excluded.expires_at else public.shopmore_password_reset_limits.expires_at end;
  return true;
end;
$$;

revoke all on function public.consume_shopmore_password_reset_limit(text, text) from public, anon, authenticated;
grant execute on function public.consume_shopmore_password_reset_limit(text, text) to service_role;
