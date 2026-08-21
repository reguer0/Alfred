-- Amplía las acciones permitidas en activity_log: edición de tareas y eventos.

alter table public.activity_log drop constraint activity_log_action_check;

alter table public.activity_log add constraint activity_log_action_check
  check (action in (
    'TASK_CREATED', 'TASK_SCHEDULED', 'TASK_STARTED', 'TASK_COMPLETED',
    'TASK_CANCELLED', 'TASK_POSTPONED', 'TASK_MOVED', 'TASK_OVERDUE',
    'TASK_UPDATED',
    'EVENT_CREATED', 'EVENT_CANCELLED', 'EVENT_UPDATED'
  ));
