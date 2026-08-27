-- 00012: series de recurrencia materializada. La tarea original que fija
-- la recurrencia es el "ancla" (series_id = null); cada instancia generada
-- guarda series_id = id del ancla. Así un escaneo periódico puede crear el
-- futuro sin duplicar instancias ni provocar cascadas infinitas.

alter table public.tasks add column series_id uuid
  references public.tasks (id) on delete cascade;

create index tasks_series_idx on public.tasks (series_id)
  where series_id is not null;