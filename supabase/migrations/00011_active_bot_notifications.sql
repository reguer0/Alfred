-- Alfred — bot activo: nuevos tipos de notificación.
-- OVERRUN: tarea IN_PROGRESS que supera su fin planificado.
-- IDLE_NUDGE: empujón cuando no hay nada en marcha habiendo pendientes.

alter table public.notifications drop constraint notifications_type_check;

alter table public.notifications
  add constraint notifications_type_check check (type in (
    'BEFORE_START', 'TIME_REMAINING', 'OVERDUE',
    'DEADLINE', 'DAILY_BRIEFING', 'EVENING_REVIEW',
    'OVERRUN', 'IDLE_NUDGE'
  ));
