-- 00014: evita duplicar instancias de series recurrentes por carrera entre
-- el escaneo de Trigger y el completado de la tarea actual. El control en
-- memoria (occurrenceDates) no es atómico; el índice único sí lo es.

-- Limpia duplicados previos (se conserva el de menor id, el ancla o la
-- instancia más antigua).
delete from public.tasks a
using public.tasks b
where a.id > b.id
  and a.series_id is not null
  and a.scheduled_start is not null
  and a.series_id = b.series_id
  and a.scheduled_start = b.scheduled_start;

create unique index tasks_series_occurrence_idx
  on public.tasks (series_id, scheduled_start)
  where series_id is not null and scheduled_start is not null;