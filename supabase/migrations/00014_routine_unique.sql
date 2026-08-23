-- Alfred — evita ocurrencias duplicadas de rutinas cuando dos
-- materializadores corren a la vez (dispatcher + webhook concurrentes).

create unique index task_templates_occurrence_uniq
  on public.tasks (source_template_id, scheduled_start)
  where source_template_id is not null;
