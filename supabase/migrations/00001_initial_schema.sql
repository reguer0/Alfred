-- Alfred — esquema inicial
-- Tablas según especificación (guia.txt §26): user_settings, tasks, events,
-- notifications, activity_log. Los usuarios viven en auth.users (Supabase Auth).

create extension if not exists "pgcrypto";

-- ──────────────────────────── user_settings ────────────────────────────

create table public.user_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  timezone text not null default 'Europe/Madrid',
  daily_briefing_enabled boolean not null default true,
  daily_briefing_time time not null default '08:30',
  evening_review_enabled boolean not null default true,
  evening_review_time time not null default '21:30',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Crea la configuración por defecto al registrarse un usuario.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  insert into public.user_settings (user_id) values (new.id);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ────────────────────────────── tasks ──────────────────────────────────

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (length(trim(title)) > 0),
  description text,
  status text not null default 'PENDING'
    check (status in ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')),
  estimated_minutes integer check (estimated_minutes > 0),
  scheduled_start timestamptz,
  scheduled_end timestamptz,
  deadline timestamptz,
  priority text not null default 'MEDIUM' check (priority in ('LOW', 'MEDIUM', 'HIGH')),
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  cancelled_at timestamptz
);

-- ────────────────────────────── events ─────────────────────────────────

create table public.events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (length(trim(title)) > 0),
  description text,
  start_at timestamptz not null,
  end_at timestamptz not null,
  location text,
  status text not null default 'CONFIRMED' check (status in ('CONFIRMED', 'CANCELLED')),
  reminder_minutes integer check (reminder_minutes >= 0),
  created_at timestamptz not null default now(),
  constraint events_valid_range check (end_at > start_at)
);

-- ─────────────────────────── notifications ─────────────────────────────

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  task_id uuid references public.tasks (id) on delete cascade,
  event_id uuid references public.events (id) on delete cascade,
  type text not null check (type in (
    'BEFORE_START', 'TIME_REMAINING', 'OVERDUE',
    'DEADLINE', 'DAILY_BRIEFING', 'EVENING_REVIEW'
  )),
  scheduled_at timestamptz not null,
  sent_at timestamptz,
  status text not null default 'SCHEDULED'
    check (status in ('SCHEDULED', 'SENT', 'CANCELLED', 'FAILED')),
  channel text not null default 'TELEGRAM'
    check (channel in ('TELEGRAM', 'WHATSAPP', 'DASHBOARD')),
  created_at timestamptz not null default now(),
  constraint notifications_valid_target check (task_id is not null or event_id is not null)
);

-- ────────────────────────── activity_log ───────────────────────────────

create table public.activity_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  task_id uuid references public.tasks (id) on delete set null,
  event_id uuid references public.events (id) on delete set null,
  action text not null check (action in (
    'TASK_CREATED', 'TASK_SCHEDULED', 'TASK_STARTED', 'TASK_COMPLETED',
    'TASK_CANCELLED', 'TASK_POSTPONED', 'TASK_MOVED', 'TASK_OVERDUE',
    'EVENT_CREATED', 'EVENT_CANCELLED'
  )),
  metadata jsonb,
  created_at timestamptz not null default now()
);

-- ──────────────────────────── índices ──────────────────────────────────

create index tasks_user_status_idx on public.tasks (user_id, status);
create index tasks_scheduled_start_idx on public.tasks (scheduled_start);
create index tasks_deadline_idx on public.tasks (deadline) where deadline is not null;
create index events_user_start_idx on public.events (user_id, start_at);
create index notifications_pending_idx on public.notifications (scheduled_at)
  where status = 'SCHEDULED';
create index activity_log_user_idx on public.activity_log (user_id, created_at desc);

-- ─────────────────────────────── RLS ───────────────────────────────────

alter table public.user_settings enable row level security;
alter table public.tasks enable row level security;
alter table public.events enable row level security;
alter table public.notifications enable row level security;
alter table public.activity_log enable row level security;

create policy "users_select_own_settings" on public.user_settings
  for select using (auth.uid() = user_id);
create policy "users_update_own_settings" on public.user_settings
  for update using (auth.uid() = user_id);

create policy "users_select_own_tasks" on public.tasks
  for select using (auth.uid() = user_id);
create policy "users_insert_own_tasks" on public.tasks
  for insert with check (auth.uid() = user_id);
create policy "users_update_own_tasks" on public.tasks
  for update using (auth.uid() = user_id);
create policy "users_delete_own_tasks" on public.tasks
  for delete using (auth.uid() = user_id);

create policy "users_select_own_events" on public.events
  for select using (auth.uid() = user_id);
create policy "users_insert_own_events" on public.events
  for insert with check (auth.uid() = user_id);
create policy "users_update_own_events" on public.events
  for update using (auth.uid() = user_id);
create policy "users_delete_own_events" on public.events
  for delete using (auth.uid() = user_id);

create policy "users_select_own_notifications" on public.notifications
  for select using (auth.uid() = user_id);
create policy "users_insert_own_notifications" on public.notifications
  for insert with check (auth.uid() = user_id);
create policy "users_update_own_notifications" on public.notifications
  for update using (auth.uid() = user_id);

create policy "users_select_own_activity" on public.activity_log
  for select using (auth.uid() = user_id);
create policy "users_insert_own_activity" on public.activity_log
  for insert with check (auth.uid() = user_id);
