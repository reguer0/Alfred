# Alfred

Asistente personal de gestión del tiempo y productividad (especificación en `guia.txt`).

Alfred sabe qué tienes que hacer, cuándo deberías hacerlo, qué llevas atrasado y
cómo reorganizar tu día cuando algo se retrasa. Se usa indistintamente desde
**Telegram** o el **Dashboard**: dos interfaces, un solo cerebro.

## Stack

| Parte       | Tecnología                          |
| ----------- | ----------------------------------- |
| Frontend    | Next.js 16 + TypeScript + Tailwind v4 |
| Componentes | shadcn/ui                           |
| Gestor      | pnpm                                |
| Backend/API | Route Handlers de Next.js           |
| Base datos  | Supabase (PostgreSQL + Auth + Realtime) |
| Scheduler   | Trigger.dev                         |
| Mensajería  | Telegram Bot API                    |
| IA          | OpenAI (parser de intenciones)      |

## Estructura

```
app/
├── (dashboard)/            # Shell visual con sidebar
│   ├── hoy/                # Vista "Hoy": ahora, después, atrasadas (§9)
│   ├── calendario/
│   ├── tareas/
│   ├── estadisticas/
│   └── configuracion/      # user_settings: briefing, review, timezone
├── api/
│   ├── health/             # Healthcheck
│   └── webhooks/telegram/  # Entrada de mensajes de Telegram (§12)
├── layout.tsx
└── page.tsx                # Redirige a /hoy
components/
└── layout/sidebar.tsx      # Navegación principal
lib/
├── supabase/               # client / server / admin
├── types/                  # Tipos de dominio y Database
└── utils.ts
supabase/
└── migrations/             # SQL versionado (tablas §26)
trigger/                    # Jobs Trigger.dev (recordatorios, briefings)
```

## Puesta en marcha

```bash
pnpm install
cp .env.example .env.local   # y rellena las credenciales
npx supabase start           # BBDD local + aplica migraciones
pnpm dev
```

## Hoja de ruta

- **MVP 1** — Auth, CRUD de tareas/eventos, Dashboard completo, Telegram bot,
  recordatorios y Daily Briefing con Trigger.dev.
- **MVP 2** — Drag & drop avanzado, detección de retrasos, Evening Review,
  replanificación, estadísticas.
- **MVP 3** — IA avanzada, planificación automática, WhatsApp, Google Calendar.
