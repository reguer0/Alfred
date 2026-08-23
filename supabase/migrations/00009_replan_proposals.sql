-- 00009: propuestas de replanificación pendientes (guia.txt §23).
-- Cuando Alfred propone "reorganiza mi tarde", la propuesta se guarda aquí
-- con su chat_id; el botón [Aceptar] del cliente Telegram llega como
-- callback_query en otra petición y necesita recuperar el payload para
-- aplicar los movimientos. Las propuestas caducan por limpieza manual:
-- son pequeñas y se borran al aceptarlas o rechazarlas.

create table public.replan_proposals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  chat_id text not null,
  payload jsonb not null,
  created_at timestamptz not null default now()
);

alter table public.replan_proposals enable row level security;

create policy "usuarios gestionan sus propias propuestas"
  on public.replan_proposals
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create index replan_proposals_user_id_idx on public.replan_proposals (user_id);
