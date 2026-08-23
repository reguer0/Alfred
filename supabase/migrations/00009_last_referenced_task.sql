-- Alfred — memoria de contexto para Telegram:
-- guarda la última tarea de la que se habló por chat, para poder decir
-- "márcala como completada" o "ponla en progreso" sin repetir el título.

alter table public.user_settings
  add column last_task_id uuid references public.tasks (id) on delete set null;
