-- 00007: tareas recurrentes (MVP 2). Al completar una tarea con
-- recurrencia, el servicio genera la siguiente instancia avanzando
-- scheduled_start el intervalo correspondiente.

alter table public.tasks add column recurrence text
  check (recurrence in ('DAILY', 'WEEKLY', 'MONTHLY'));
