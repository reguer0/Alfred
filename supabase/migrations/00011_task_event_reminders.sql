-- 00011: preferencias de aviso por tarea/evento.
-- reminder_minutes: minutos antes del inicio del aviso previo (null = 10).
-- remind_at_start: si avisar también cuando llegue la hora (por defecto sí).
-- Nuevo tipo de notificación AT_START para el aviso "ya empieza".

alter table public.tasks add column reminder_minutes integer
  check (reminder_minutes >= 0);
alter table public.tasks add column remind_at_start boolean not null default true;
alter table public.events add column remind_at_start boolean not null default true;

alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in (
    'BEFORE_START', 'AT_START', 'TIME_REMAINING', 'OVERDUE',
    'DEADLINE', 'DAILY_BRIEFING', 'EVENING_REVIEW'
  ));
