# Trigger.dev — el reloj de Alfred

Jobs programados (guia.txt §6, §17, §19–23):

- `reminders.ts` — escaneo por minuto: recordatorios (antes de empezar,
  tiempo restante, deadline) y alertas de retraso. El estado se deriva
  de la base de datos en cada pasada, por eso mover o posponer no
  necesita recalcular jobs.
- `reports.ts` — Daily Briefing (§20) y Evening Review (§21) a la hora
  configurada por cada usuario en su zona horaria, una vez al día.
- `recurring.ts` — cada 30 min materializa las instancias futuras (7 días)
  de las tareas recurrentes para que aparezcan cada día aunque no se
  complete la instancia actual.

## Puesta en marcha

1. Crea cuenta y proyecto en https://cloud.trigger.dev
2. Copia el *project ref* en `.env.local` como `TRIGGER_PROJECT_REF`
3. Copia la DEV secret key como `TRIGGER_SECRET_KEY`
4. En el dashboard de Trigger.dev, añade las variables de entorno que
   usan las tareas: `NEXT_PUBLIC_SUPABASE_URL`,
   `SUPABASE_SERVICE_ROLE_KEY`, `TELEGRAM_BOT_TOKEN`.
5. Desarrollo:

```bash
npx trigger.dev@latest dev
```

Las tareas se registran en el dashboard y los cron quedan activos al
desplegar (`npx trigger.dev@latest deploy`).
