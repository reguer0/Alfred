#!/usr/bin/env node
// Desarrollo sin túnel: hace polling de Telegram y reenvía cada update
// al webhook local. Uso: node scripts/telegram-dev.mjs [url]
// Requiere el dev server corriendo (pnpm dev).

import { readFileSync } from "node:fs";

const APP_URL = process.argv[2] ?? "http://localhost:3000";

function loadEnv(path) {
  try {
    for (const line of readFileSync(path, "utf8").split("\n")) {
      const match = /^([A-Z_]+)=(.*)$/.exec(line.trim());
      if (match && !process.env[match[1]]) {
        process.env[match[1]] = match[2];
      }
    }
  } catch {
    // .env.local opcional si las vars ya están exportadas.
  }
}

loadEnv(new URL("../.env.local", import.meta.url));

const TOKEN = process.env.TELEGRAM_BOT_TOKEN;
if (!TOKEN) {
  console.error("Falta TELEGRAM_BOT_TOKEN");
  process.exit(1);
}

const api = (method, body) =>
  fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: JSON.stringify(body),
  }).then((r) => r.json());

// Sin Trigger.dev en local, este script dispara el cron de notificaciones
// cada minuto contra el endpoint interno del dev server.
const CRON_SECRET = process.env.TELEGRAM_WEBHOOK_SECRET ?? "";
setInterval(() => {
  fetch(`${APP_URL}/api/cron/dispatch`, {
    method: "POST",
    headers: { "x-cron-secret": CRON_SECRET },
  })
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (data && data.sent > 0) console.log(`[cron] ${data.sent} avisos enviados`);
    })
    .catch(() => undefined);
}, 60_000);

const me = await api("getMe");
if (!me.ok) {
  console.error("Token no válido:", me.description);
  process.exit(1);
}
console.log(`Polling como @${me.result.username} → ${APP_URL}`);

await api("deleteWebhook", { drop_pending_updates: false });
console.log("Webhook eliminado (necesario para polling).");

let offset = 0;
for (;;) {
  try {
    const { ok, result = [] } = await api("getUpdates", {
      offset,
      timeout: 25,
      allowed_updates: ["message"],
    });

    if (!ok) {
      console.error("getUpdates falló");
      await new Promise((r) => setTimeout(r, 3000));
      continue;
    }

    for (const update of result) {
      offset = update.update_id + 1;

      const response = await fetch(`${APP_URL}/api/webhooks/telegram`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-telegram-bot-api-secret-token":
            process.env.TELEGRAM_WEBHOOK_SECRET ?? "",
        },
        body: JSON.stringify(update),
      });

      if (!response.ok) {
        console.error(`webhook respondió ${response.status}`);
      }
    }
  } catch (cause) {
    console.error("error:", cause.message);
    await new Promise((r) => setTimeout(r, 3000));
  }
}
