-- Add message types so the customer notification bell can distinguish promotions,
-- important warnings, announcements, order updates and support messages.
alter table public.messages
  add column if not exists category text not null default 'announcement';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'messages_category_check'
      and conrelid = 'public.messages'::regclass
  ) then
    alter table public.messages
      add constraint messages_category_check
      check (category in ('announcement', 'promotion', 'warning', 'order', 'support'));
  end if;
end
$$;

create index if not exists messages_user_unread_created_idx
  on public.messages (user_id, created_at desc)
  where read_at is null;
