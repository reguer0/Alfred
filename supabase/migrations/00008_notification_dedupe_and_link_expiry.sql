-- 00008: robustez de notificaciones y vinculación.
-- 1) Índice único parcial: impide duplicados por carrera cuando dos pasadas
--    del cron se solapan (mismo usuario, tipo, destino y día).
-- 2) telegram_link_expires_at: los códigos de vinculación caducan.
-- 3) TASK_DELETED como acción válida en activity_log.

alter table public.user_settings add column telegram_link_expires_at timestamptz;

create unique index notifications_sent_dedupe_idx
  on public.notifications (
    user_id,
    type,
    (coalesce(task_id, '00000000-0000-0000-0000-000000000000'::uuid)),
    (coalesce(event_id, '00000000-0000-0000-0000-000000000000'::uuid)),
    ((scheduled_at at time zone 'utc')::date)
  )
  where status = 'SENT';

alter table public.activity_log drop constraint activity_log_action_check;

alter table public.activity_log add constraint activity_log_action_check
  check (action in (
    'TASK_CREATED', 'TASK_SCHEDULED', 'TASK_STARTED', 'TASK_COMPLETED',
    'TASK_CANCELLED', 'TASK_POSTPONED', 'TASK_MOVED', 'TASK_OVERDUE',
    'TASK_UPDATED', 'TASK_DELETED',
    'EVENT_CREATED', 'EVENT_CANCELLED', 'EVENT_UPDATED'
  ));
