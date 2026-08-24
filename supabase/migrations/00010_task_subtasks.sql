-- 00010: subtareas. Una tarea puede colgar de otra (un nivel):
-- el padre es el contenedor y las hijas son los bloques
-- schedulables (p. ej. "Estudiar" → "Mates 11:00", "Lógica 13:00").

alter table public.tasks add column parent_task_id uuid
  references public.tasks (id) on delete cascade;

create index tasks_parent_idx on public.tasks (parent_task_id)
  where parent_task_id is not null;
