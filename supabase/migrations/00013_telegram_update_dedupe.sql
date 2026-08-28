-- 00013: idempotencia del webhook de Telegram.
-- Telegram reintenta un update si no recibe un 200; para no crear tareas,
-- eventos ni aplicar replanificaciones dos veces se registran los update_id
-- ya procesados. La comprobación + inserción es atómica por la PK.

create table public.telegram_processed_updates (
  update_id bigint primary key,
  processed_at timestamptz not null default now()
);

create index telegram_processed_updates_created_idx
  on public.telegram_processed_updates (processed_at desc);

alter table public.telegram_processed_updates enable row level security;