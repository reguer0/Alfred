# Trigger.dev — el reloj de Alfred

Aquí vivirán los jobs programados (guia.txt §6):

- Recordatorios de tareas y eventos (antes de empezar, tiempo restante, deadline).
- Daily Briefing (por defecto 08:30 según `user_settings`).
- Evening Review (por defecto 21:30).
- Detección de tareas atrasadas.
- Replanificación.

## Inicialización (pendiente)

El init requiere cuenta en trigger.dev, por eso no está configurado todavía.
Para activarlo en el MVP 1:

```bash
npx trigger.dev@latest init
```

Eso creará `trigger.config.ts` y registrará esta carpeta como fuente de jobs.
Los jobs se definen como archivos TS dentro de `trigger/` (p. ej. `trigger/daily-briefing.ts`).

## Flujo previsto

```
Crear reunión / tarea
       ↓
Guardar en Supabase (+ notificaciones SCHEDULED)
       ↓
Job Trigger.dev esperando a la hora programada
       ↓
Enviar mensaje por Telegram
```
