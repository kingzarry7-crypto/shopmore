-- Ensure the in-app customer inbox and admin broadcast history exist.
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text not null,
  read_at timestamptz,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create index if not exists messages_user_created_idx
  on public.messages(user_id, created_at desc);
create index if not exists messages_unread_idx
  on public.messages(user_id, created_at desc) where read_at is null;

alter table public.messages enable row level security;
drop policy if exists messages_customer_read on public.messages;
create policy messages_customer_read on public.messages
  for select to authenticated using (user_id = auth.uid() or public.is_admin());
drop policy if exists messages_customer_mark_read on public.messages;
create policy messages_customer_mark_read on public.messages
  for update to authenticated using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Customers may only update the read marker; message content and ownership
-- remain writable only by the trusted server/service role.
revoke all on public.messages from anon, authenticated;
grant select on public.messages to authenticated;
grant update (read_at) on public.messages to authenticated;
grant all on public.messages to service_role;

create table if not exists public.broadcasts (
  id uuid primary key default gen_random_uuid(),
  subject text not null,
  message text not null,
  audience text not null default 'subscribers',
  sent_count integer not null default 0,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
alter table public.broadcasts enable row level security;
drop policy if exists broadcasts_admin_read on public.broadcasts;
create policy broadcasts_admin_read on public.broadcasts
  for select to authenticated using (public.is_admin());
revoke all on public.broadcasts from anon, authenticated;
grant select on public.broadcasts to authenticated;
grant all on public.broadcasts to service_role;
