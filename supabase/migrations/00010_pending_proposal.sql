-- Alfred — propuesta de replanificación pendiente:
-- guarda la sugerencia activa ("hay hueco a las X, ¿la coloco ahí?") para
-- poder responder "sí" / "no" desde el chat sin repetir el contexto.

alter table public.user_settings
  add column pending_proposal jsonb;
