-- 00006: permitir notificaciones sin tarea/evento asociado para los
-- mensajes globales del usuario (Daily Briefing y Evening Review).

alter table public.notifications drop constraint notifications_valid_target;

alter table public.notifications add constraint notifications_valid_target
  check (
    task_id is not null
    or event_id is not null
    or type in ('DAILY_BRIEFING', 'EVENING_REVIEW')
  );

create index notifications_user_type_idx
  on public.notifications (user_id, type, scheduled_at);
