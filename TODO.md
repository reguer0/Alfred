# Alfred — Tareas pendientes

Basado en `guia.txt` (§33–35). La estructura base ya está hecha; esto es lo que falta.

## ✅ Hecho — Estructura base

- [x] Scaffold Next.js 16 + TypeScript + Tailwind v4 + shadcn/ui
- [x] Tipos de dominio (`lib/types`) y tipos `Database`
- [x] Clientes Supabase: browser / server / admin
- [x] Migración SQL inicial: tablas, RLS, índices, trigger de settings
- [x] Shell del dashboard: sidebar + páginas stub (Hoy, Calendario, Tareas, Estadísticas, Configuración)
- [x] Stubs API: `/api/health`, `/api/webhooks/telegram`
- [x] `.env.example` y documentación (READMEs)

---

## MVP 1 — Núcleo

### Infraestructura
- [x] Crear proyecto Supabase (remoto: `yzxrfujqhmkpsxtmdtmp`)
- [x] Aplicar migraciones `00001`–`00009` ✓ (tablas, RLS, trigger, acciones de activity_log,
      realtime, políticas de settings, telegram linking, notification targets, recurrentes,
      dedupe de notificaciones + caducidad de códigos, memoria de contexto `last_task_id`)
- [x] Rellenar `.env.local` con credenciales reales (publishable + service role)
- [x] Instalar y configurar Zod (`lib/auth/schemas.ts`, `lib/tasks/schema.ts`, `lib/events/schema.ts`)

### Auth (guia.txt §5)
- [x] `proxy.ts` (antes middleware) para refresco de sesión Supabase y protección de rutas
- [x] Página de login (email + contraseña, registro incluido)
- [x] Callback de auth (`/auth/callback`) y logout (acción en sidebar)
- [x] Proteger rutas del dashboard (redirigir a login si no hay sesión)
- [x] Vincular `chat_id` de Telegram al usuario autenticado

### Lógica de negocio
- [x] Servicios/repositorios de tasks y events (`lib/tasks/service.ts`, `lib/events/service.ts`)
- [x] Esquemas Zod: crear/editar tarea, evento, posponer, mover
- [x] Registro automático en `activity_log` en cada acción (§27)
- [x] Cancelación de notificaciones pendientes al completar/cancelar/mover (§13)

### API REST (Route Handlers)
- [x] CRUD completo de `tasks` (GET/POST/PATCH/DELETE + filtros de lista)
- [x] CRUD completo de `events` (GET/POST/PATCH/DELETE + rango de fechas)
- [x] Acciones: iniciar, completar, cancelar (≠ eliminar), posponer, mover vía `/actions` (§13–17)

### Dashboard funcional (§8–11)
- [x] Vista "Hoy" real: tarea actual con progreso y tiempo restante, próximas, atrasadas con acciones rápidas, timeline del día, trabajo estimado pendiente (§9)
- [x] Lista de tareas/eventos con filtros por estado
- [x] Formulario crear/editar tarea y evento (título, duración, deadline, prioridad, recordatorio)
- [x] Botones completar / cancelar / posponer (+30 min) / editar-mover / eliminar en cada elemento
- [x] Calendario semanal con eventos fijos y tareas planificadas
- [x] Timeline del día (§8)
- [x] Suscripción Supabase Realtime: cambios desde Telegram reflejan sin refrescar (§25) + auto-refresh cada minuto

### Telegram Bot (§7, §12)
- [x] Crear bot con @BotFather y registrar webhook (`@Alfred_mn_bot`; endpoint + validación por secret; en local, `scripts/telegram-dev.mjs` hace polling)
- [x] Parser IA con Groq (API compatible con OpenAI; `AI_API_KEY`/`AI_BASE_URL`/`AI_MODEL`, modelo `openai/gpt-oss-120b`): mensaje → intención JSON estructurada (§28)
- [x] Validación de la intención en backend antes de ejecutar
- [x] Intenciones (2026-08-23): `create_task` (prioridad/límite/descripción/recurrencia), `delete_task`,
      `update_task` unificada (hora, duración, prioridad, estado, título), `postpone_task`, `query_tasks` (+día),
      `query_priorities`, `query_task`, `create_event`, `unknown` como fallback honesto
- [x] Intenciones múltiples por mensaje ("dejo X y me pongo con Y" → array de hasta 3 intenciones)
- [x] Memoria de contexto: `last_task_id` en `user_settings` para pronombres ("ponla en progreso", "márcala completada")
- [x] Búsqueda tolerante por título (ignora acentos, match palabra a palabra, incluye tareas no activas)
- [x] Respuestas de confirmación con formato (✅ creado, recordatorio, etc.)
- [x] Identificación de usuario por chat_id (código de vinculación desde Configuración)

### Trigger.dev (§6)
- [x] `npx trigger.dev@latest init` y config del proyecto (`trigger.config.ts` + tareas v4; claves verificadas y env vars subidas al dashboard) (§6)
- [x] Job de recordatorios: antes de empezar, tiempo restante, deadline (§22)
- [x] Job Daily Briefing según `user_settings` (hora/zona horaria) (§20)
- [x] Envío de mensajes vía Telegram Bot API
- [x] Recalcular jobs al mover/posponer (resuelto por diseño de escaneo: el estado se deriva de la BBDD en cada pasada) (§17)
- [x] Pendiente local resuelto (2026-08-23): dispatcher propio sin Trigger.dev —
      `POST /api/cron/dispatch` protegido por `CRON_SECRET` y llamado cada 60 s desde
      `scripts/telegram-dev.mjs`; los avisos proactivos ya funcionan en desarrollo

### Configuración (§20)
- [x] Página de configuración funcional: timezone, Daily Briefing on/off + hora, Evening Review on/off + hora

---

## MVP 2

- [x] Evening Review diario (resumen completadas/pendientes/tiempo trabajado) (§21)
- [x] Detección de retrasos: alertas cuando una tarea supera su fin estimado (§19, §23)
- [x] Replanificación interactiva completa (2026-08-23):
  - Propuesta persistida en `user_settings.pending_proposal` (migración `00010`);
    el bot entiende "sí" / "no" como respuesta directa sin pasar por el parser
  - Intent `reorganize_afternoon` ("reorganiza mi tarde"): toma la tarea atrasada
    más urgente, busca hueco (`lib/scheduling/slots.ts` + `propose.ts`, compartido
    con el dispatcher) y guarda la propuesta
  - Cualquier acción posterior deja obsoleta la propuesta pendiente
  - [ ] Partir una tarea (completa/parcial) para encajarla en huecos pequeños
- [ ] Drag & drop avanzado en calendario con re-agendado de recordatorios
- [x] Estadísticas: completadas/canceladas/atrasadas, tiempo estimado vs real, productividad semanal (§30)
      (página `/estadisticas` + `lib/stats/compute.ts` ya operativas)
- [~] Tareas recurrentes:
  - [x] Backend: esquema `recurrence` (DAILY/WEEKLY/MONTHLY) + regeneración de la siguiente
        ocurrencia al completar (`lib/tasks/service.ts`)
  - [x] UI del dashboard: selector en formulario + badge en lista; vía Telegram:
        crear con recurrencia y consulta funcionan
- [ ] Integración Google Calendar
- [x] PWA instalable (§31): `app/manifest.ts` + `public/sw.js` + registro en layout;
      manifest y sw exentos de auth en `proxy.ts`

---

## MVP 3

- [ ] Planificación automática con IA: "Organízame mañana" con validación de conflictos en backend (§29)
- [ ] Aprendizaje de tiempos: sugerir duraciones basadas en historial ("¿Reservo 85 min?") (§30)
- [ ] WhatsApp Business Cloud API como canal adicional (§32)
- [ ] Integración Outlook
- [ ] Automatizaciones, hábitos y contexto

---

## Deuda técnica / transversal

- [ ] Manejo de errores consistente en APIs y UI (estados de carga, vacío, error)
- [~] Tests: base con Vitest (32 tests: hoy, stats, recurrence, date utils, intents del parser);
      falta cobertura de servicios de negocio y pruebas E2E del parser contra Groq
- [ ] Deploy en Vercel + webhooks/secretos en producción
