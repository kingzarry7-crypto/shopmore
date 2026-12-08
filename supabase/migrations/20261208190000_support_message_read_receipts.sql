-- Add explicit read receipts for customer/admin support messages.
-- Safe to apply as a normal forward migration; no existing message history is discarded.
alter table public.support_messages
  add column if not exists is_read boolean not null default false,
  add column if not exists read_at timestamptz;

create index if not exists support_messages_unread_by_conversation_idx
  on public.support_messages(conversation_id, sender_type, created_at)
  where is_internal = false and is_read = false;

comment on column public.support_messages.is_read is
  'Whether the message has been viewed by the opposite conversation participant.';
comment on column public.support_messages.read_at is
  'Timestamp when the opposite conversation participant first marked the message as read.';
