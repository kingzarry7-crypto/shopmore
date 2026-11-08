-- SHOPMORE AI customer support: private conversation records, FAQs and assistant settings.
create table if not exists public.support_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  guest_access_hash text,
  guest_name text not null default '',
  guest_email text not null default '',
  order_id uuid references public.orders(id) on delete set null,
  order_number text not null default '',
  subject text not null default 'Customer support',
  status text not null default 'open' check (status in ('open','pending_customer','pending_support','resolved')),
  priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  channel text not null default 'web',
  assigned_admin_id uuid references public.profiles(id) on delete set null,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz,
  constraint support_conversation_owner_check check (user_id is not null or guest_access_hash is not null)
);
create index if not exists support_conversations_last_message_idx on public.support_conversations(last_message_at desc);
create index if not exists support_conversations_status_idx on public.support_conversations(status,last_message_at desc);
create index if not exists support_conversations_user_idx on public.support_conversations(user_id,last_message_at desc);

create table if not exists public.support_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.support_conversations(id) on delete cascade,
  sender_type text not null check (sender_type in ('customer','assistant','admin','system')),
  sender_id uuid references public.profiles(id) on delete set null,
  body text not null default '',
  attachments jsonb not null default '[]'::jsonb,
  is_internal boolean not null default false,
  created_at timestamptz not null default now(),
  constraint support_message_content_check check (length(body) <= 8000)
);
create index if not exists support_messages_conversation_idx on public.support_messages(conversation_id,created_at asc);

create table if not exists public.support_faqs (
  id uuid primary key default gen_random_uuid(),
  question text not null,
  answer text not null,
  category text not null default 'general',
  active boolean not null default true,
  sort_order integer not null default 0,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists support_faqs_active_idx on public.support_faqs(active,sort_order);

create table if not exists public.support_settings (
  id integer primary key default 1 check (id = 1),
  assistant_name text not null default 'SHOPMORE virtual assistant',
  welcome_message text not null default 'Hello! 👋 Welcome to SHOPMORE. I’m your SHOPMORE virtual assistant. I’m here to help you with your shopping experience. What can I help you with today?',
  system_instructions text not null default '',
  whatsapp_number text not null default '',
  support_email text not null default '',
  business_hours text not null default '',
  delivery_policy text not null default '',
  returns_policy text not null default '',
  payment_methods text not null default '',
  ai_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.support_settings(id) values(1) on conflict(id) do nothing;

alter table public.support_conversations enable row level security;
alter table public.support_messages enable row level security;
alter table public.support_faqs enable row level security;
alter table public.support_settings enable row level security;
revoke all on public.support_conversations, public.support_messages, public.support_faqs, public.support_settings from anon, authenticated;
grant all on public.support_conversations, public.support_messages, public.support_faqs, public.support_settings to service_role;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('support-attachments','support-attachments',false,5242880,array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict(id) do update set public=false,file_size_limit=5242880,allowed_mime_types=excluded.allowed_mime_types;
