-- Shared, atomic rate limiting for ShopMore owner email OTP requests.
-- The API stores only server-keyed HMAC digests, never raw email addresses or IPs.
create table if not exists public.owner_otp_rate_limits (
  bucket text not null check (bucket in ('email', 'ip')),
  subject_hash text not null check (subject_hash ~ '^[0-9a-f]{64}$'),
  request_count integer not null check (request_count > 0),
  expires_at timestamptz not null,
  primary key (bucket, subject_hash)
);

create index if not exists owner_otp_rate_limits_expiry_idx
  on public.owner_otp_rate_limits (expires_at);

alter table public.owner_otp_rate_limits enable row level security;
revoke all on table public.owner_otp_rate_limits from public, anon, authenticated;
grant all on table public.owner_otp_rate_limits to service_role;

create or replace function public.consume_owner_otp_rate_limit(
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
    raise exception 'Invalid owner OTP rate-limit key';
  end if;

  v_email_lock := hashtextextended('owner-otp:email:' || p_email_hash, 0);
  v_ip_lock := hashtextextended('owner-otp:ip:' || p_ip_hash, 0);

  -- Acquire both per-subject locks in a deterministic order to prevent deadlocks.
  if v_email_lock < v_ip_lock then
    perform pg_advisory_xact_lock(v_email_lock);
    if v_email_lock <> v_ip_lock then perform pg_advisory_xact_lock(v_ip_lock); end if;
  else
    perform pg_advisory_xact_lock(v_ip_lock);
    if v_email_lock <> v_ip_lock then perform pg_advisory_xact_lock(v_email_lock); end if;
  end if;

  -- Bound cleanup work so unique, expired attacker identifiers do not accumulate forever.
  delete from public.owner_otp_rate_limits
  where ctid in (
    select ctid from public.owner_otp_rate_limits
    where expires_at <= v_now
    order by expires_at
    limit 100
  );

  if exists (
    select 1 from public.owner_otp_rate_limits
    where bucket = 'email'
      and subject_hash = p_email_hash
      and expires_at > v_now
  ) then
    return false;
  end if;

  -- Enforce the hourly IP ceiling against the stored counter while holding its
  -- transaction-scoped advisory lock, so concurrent requests cannot pass together.
  if exists (
    select 1 from public.owner_otp_rate_limits
    where bucket = 'ip'
      and subject_hash = p_ip_hash
      and expires_at > v_now
      and request_count >= 10
  ) then
    return false;
  end if;

  insert into public.owner_otp_rate_limits (bucket, subject_hash, request_count, expires_at)
  values ('email', p_email_hash, 1, v_now + interval '60 seconds')
  on conflict (bucket, subject_hash) do update
    set request_count = 1, expires_at = excluded.expires_at;

  insert into public.owner_otp_rate_limits (bucket, subject_hash, request_count, expires_at)
  values ('ip', p_ip_hash, 1, v_now + interval '1 hour')
  on conflict (bucket, subject_hash) do update
    set request_count = case
          when public.owner_otp_rate_limits.expires_at <= v_now then 1
          else public.owner_otp_rate_limits.request_count + 1
        end,
        expires_at = case
          when public.owner_otp_rate_limits.expires_at <= v_now then excluded.expires_at
          else public.owner_otp_rate_limits.expires_at
        end;

  return true;
end;
$$;

revoke all on function public.consume_owner_otp_rate_limit(text, text) from public;
revoke all on function public.consume_owner_otp_rate_limit(text, text) from anon;
revoke all on function public.consume_owner_otp_rate_limit(text, text) from authenticated;
grant execute on function public.consume_owner_otp_rate_limit(text, text) to service_role;
