#!/usr/bin/env node
// Worker de Trigger.dev en local: ejecuta los crons de trigger/reminders.ts
// (recordatorios por minuto) e informes. Uso: node scripts/trigger-dev.mjs

import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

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

if (!process.env.TRIGGER_SECRET_KEY || !process.env.TRIGGER_PROJECT_REF) {
  console.error("Faltan TRIGGER_SECRET_KEY o TRIGGER_PROJECT_REF");
  process.exit(1);
}

const result = spawnSync("npx", ["--yes", "trigger.dev@latest", "dev"], {
  stdio: "inherit",
});
process.exit(result.status ?? 1);
