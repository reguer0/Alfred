-- 00005: vinculación de Telegram (guia.txt §7).
-- telegram_chat_id identifica al usuario cuando escribe al bot;
-- telegram_link_code es el código temporal que se muestra en el dashboard
-- y que el usuario envía con /start para vincular su cuenta.

alter table public.user_settings add column telegram_chat_id text;
alter table public.user_settings add column telegram_link_code text;

create unique index user_settings_telegram_chat_id_idx
  on public.user_settings (telegram_chat_id)
  where telegram_chat_id is not null;

create index user_settings_telegram_link_code_idx
  on public.user_settings (telegram_link_code)
  where telegram_link_code is not null;
