-- 00004: política INSERT en user_settings para que el servicio pueda
-- auto-crear la fila si el trigger de registro no la creó (guia.txt §26).

create policy "users_insert_own_settings" on public.user_settings
  for insert with check (auth.uid() = user_id);
