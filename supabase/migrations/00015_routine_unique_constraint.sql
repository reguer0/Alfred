-- Alfred — el ON CONFLICT de PostgREST no puede apoyarse en un índice
-- parcial; se usa una constraint única completa. Las filas sin plantilla
-- (source_template_id NULL) nunca colisionan porque NULL != NULL.

drop index if exists public.task_templates_occurrence_uniq;

alter table public.tasks
  add constraint tasks_template_slot_uniq
  unique (source_template_id, scheduled_start);
