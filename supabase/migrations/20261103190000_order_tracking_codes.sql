-- Automatic customer tracking references for every new and existing order.
-- Use PostgreSQL's built-in UUID generator; this does not depend on pgcrypto's gen_random_bytes.
create or replace function public.generate_shopmore_tracking_code()
returns text
language plpgsql
volatile
set search_path = public, pg_temp
as $$
declare
  candidate text;
begin
  loop
    candidate := 'SM-' || to_char(now() at time zone 'UTC', 'YYYY') || '-' ||
      upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
    if not exists (select 1 from public.orders where tracking_code = candidate) then
      return candidate;
    end if;
  end loop;
end;
$$;

alter table public.orders add column if not exists tracking_code text;

create unique index if not exists orders_tracking_code_unique
  on public.orders (tracking_code)
  where tracking_code is not null;

create or replace function public.set_shopmore_tracking_code()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.tracking_code is null or btrim(new.tracking_code) = '' then
    new.tracking_code := public.generate_shopmore_tracking_code();
  end if;
  return new;
end;
$$;

drop trigger if exists orders_tracking_code_before_insert on public.orders;
create trigger orders_tracking_code_before_insert
before insert on public.orders
for each row execute function public.set_shopmore_tracking_code();

update public.orders
set tracking_code = public.generate_shopmore_tracking_code()
where tracking_code is null or btrim(tracking_code) = '';

alter table public.orders alter column tracking_code set not null;

revoke all on function public.generate_shopmore_tracking_code() from public, anon, authenticated;
revoke all on function public.set_shopmore_tracking_code() from public, anon, authenticated;
