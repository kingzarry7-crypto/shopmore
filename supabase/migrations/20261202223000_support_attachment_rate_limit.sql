-- Extend the shared atomic rate limiter to private support image uploads.
alter table public.shopmore_ai_rate_limits
  drop constraint if exists shopmore_ai_rate_limits_bucket_check;

alter table public.shopmore_ai_rate_limits
  add constraint shopmore_ai_rate_limits_bucket_check
  check (bucket in ('visual_search', 'support_chat', 'support_attachment'));

create or replace function public.consume_shopmore_ai_rate_limit(
  p_bucket text,
  p_subject_hash text,
  p_limit integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_count integer;
  v_expiry timestamptz;
begin
  if p_bucket is null or p_bucket not in ('visual_search', 'support_chat', 'support_attachment')
     or p_subject_hash is null or p_subject_hash !~ '^[0-9a-f]{64}$'
     or p_limit is null or p_limit < 1 or p_limit > 1000
     or p_window_seconds is null or p_window_seconds < 1 or p_window_seconds > 86400 then
    raise exception 'Invalid ShopMore rate-limit parameters';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('shopmore-ai:' || p_bucket || ':' || p_subject_hash, 0)
  );

  delete from public.shopmore_ai_rate_limits
  where ctid in (
    select ctid from public.shopmore_ai_rate_limits
    where expires_at <= v_now
    order by expires_at
    limit 100
  );

  select request_count, expires_at
    into v_count, v_expiry
  from public.shopmore_ai_rate_limits
  where bucket = p_bucket and subject_hash = p_subject_hash;

  if found and v_expiry > v_now and v_count >= p_limit then
    return false;
  end if;

  insert into public.shopmore_ai_rate_limits (bucket, subject_hash, request_count, expires_at)
  values (p_bucket, p_subject_hash, 1, v_now + make_interval(secs => p_window_seconds))
  on conflict (bucket, subject_hash) do update
    set request_count = case
          when public.shopmore_ai_rate_limits.expires_at <= v_now then 1
          else public.shopmore_ai_rate_limits.request_count + 1
        end,
        expires_at = case
          when public.shopmore_ai_rate_limits.expires_at <= v_now
            then excluded.expires_at
          else public.shopmore_ai_rate_limits.expires_at
        end;

  return true;
end;
$$;

revoke all on function public.consume_shopmore_ai_rate_limit(text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_shopmore_ai_rate_limit(text, text, integer, integer) to service_role;
