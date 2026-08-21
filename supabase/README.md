# Supabase — la memoria de Alfred

PostgreSQL + Auth + Realtime (guia.txt §5). Fuente única de verdad del sistema.

## Esquema

- `supabase/migrations/00001_initial_schema.sql` — tablas iniciales:
  `user_settings`, `tasks`, `events`, `notifications`, `activity_log`,
  con RLS por usuario, trigger de settings al registrarse e índices.

## Desarrollo local

```bash
npx supabase login
npx supabase init          # si aún no existe supabase/config.toml
npx supabase start         # levanta la BBDD local
npx supabase db reset      # aplica migraciones y seeds
```

Las credenciales locales aparecen al hacer `supabase start`; cópialas a `.env.local`
(usando `.env.example` como plantilla).

## Aplicar migraciones en remoto

```bash
npx supabase link --project-ref <project-ref>
npx supabase db push
```

## Notas

- La IA nunca accede directamente a la BBDD: solo genera intenciones JSON que el
  backend valida antes de escribir (guia.txt §28).
- El cliente admin (`lib/supabase/admin.ts`, service role) ignora RLS: usarlo
  únicamente en servidor (webhooks, jobs de Trigger.dev).
