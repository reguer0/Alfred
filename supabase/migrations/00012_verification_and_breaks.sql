-- Alfred — verificación de finalización y separación tarea/descanso.
--
-- AWAITING_VERIFICATION: la tarea pasó su fin, se preguntó al usuario y no
-- respondió dentro de la ventana de gracia. Deja de contar como "en progreso"
-- hasta que confirme (completada, más tiempo o descartada).
--
-- kind: distingue tareas de descansos. Los descansos no computan como tiempo
-- productivo en estadísticas y se muestran distintos en el tablero.

alter table public.tasks drop constraint tasks_status_check;

alter table public.tasks
  add constraint tasks_status_check check (status in (
    'PENDING', 'IN_PROGRESS', 'AWAITING_VERIFICATION', 'COMPLETED', 'CANCELLED'
  ));

alter table public.tasks
  add column kind text not null default 'task'
    check (kind in ('task', 'break'));

-- Tareas ya existentes cuyo título es claramente un descanso.
update public.tasks
  set kind = 'break'
  where title ~* '\m(descanso|pausa|break)\M';

alter table public.notifications drop constraint notifications_type_check;

alter table public.notifications
  add constraint notifications_type_check check (type in (
    'BEFORE_START', 'TIME_REMAINING', 'OVERDUE',
    'DEADLINE', 'DAILY_BRIEFING', 'EVENING_REVIEW',
    'OVERRUN', 'IDLE_NUDGE', 'VERIFY_NUDGE'
  ));
