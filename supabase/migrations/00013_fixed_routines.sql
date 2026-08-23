-- Alfred — rutinas fijas (tareas periódicas con plantilla).
--
-- Una plantilla describe la repetición ("dormir 00:00–08:30 a diario",
-- "reunión de trabajo 9:45–10:00 de lunes a viernes") y un materializador
-- genera las ocurrencias concretas de los próximos 7 días como tareas
-- normales. Cada ocurrencia apunta a su plantilla vía source_template_id.

create table public.task_templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (length(trim(title)) > 0),
  kind text not null default 'task' check (kind in ('task', 'break')),
  estimated_minutes integer not null check (estimated_minutes > 0),
  priority text not null default 'MEDIUM' check (priority in ('LOW', 'MEDIUM', 'HIGH')),
  recurrence text not null check (recurrence in ('DAILY', 'WEEKLY', 'MONTHLY')),
  -- Días ISO 1=lunes … 7=domingo; null = todos los días (DAILY).
  recurrence_days integer[] check (recurrence_days is null or array_length(recurrence_days, 1) > 0),
  start_time text not null check (start_time ~ '^\d{2}:\d{2}$'),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index task_templates_user_idx on public.task_templates (user_id) where active;

alter table public.task_templates enable row level security;

create policy "users_select_own_templates" on public.task_templates
  for select using (auth.uid() = user_id);
create policy "users_insert_own_templates" on public.task_templates
  for insert with check (auth.uid() = user_id);
create policy "users_update_own_templates" on public.task_templates
  for update using (auth.uid() = user_id);
create policy "users_delete_own_templates" on public.task_templates
  for delete using (auth.uid() = user_id);

alter table public.tasks
  add column source_template_id uuid references public.task_templates (id) on delete cascade;

create index tasks_template_idx on public.tasks (source_template_id, scheduled_start)
  where source_template_id is not null;
