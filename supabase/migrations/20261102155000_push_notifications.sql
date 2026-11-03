create table if not exists public.push_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  token text not null unique,
  platform text not null check (platform = 'android'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.push_devices enable row level security;
revoke all on table public.push_devices from public, anon, authenticated;
grant all on table public.push_devices to service_role;

create table if not exists public.push_welcome_sent (
  user_id uuid primary key references auth.users(id) on delete cascade,
  sent_at timestamptz not null default now()
);

alter table public.push_welcome_sent enable row level security;
revoke all on table public.push_welcome_sent from public, anon, authenticated;
grant all on table public.push_welcome_sent to service_role;

create table if not exists public.push_join_notifications (
  character_id uuid primary key references public.characters(id) on delete cascade,
  sent_at timestamptz not null default now()
);

alter table public.push_join_notifications enable row level security;
revoke all on table public.push_join_notifications from public, anon, authenticated;
grant all on table public.push_join_notifications to service_role;
