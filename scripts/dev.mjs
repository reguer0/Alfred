#!/usr/bin/env node
// Lanza el dev server de Next, el bot de Telegram y el worker de
// Trigger.dev (recordatorios) juntos.
// Uso: pnpm dev:all  (Ctrl+C apaga todos; si uno cae, se apagan los demás)

import { spawn } from "node:child_process";

const JOBS = [
  { name: "next", command: "pnpm", args: ["dev"] },
  { name: "bot", command: "node", args: ["scripts/telegram-dev.mjs"] },
  { name: "trigger", command: "node", args: ["scripts/trigger-dev.mjs"] },
];

const COLORS = { next: "\x1b[36m", bot: "\x1b[35m", trigger: "\x1b[33m" };
const RESET = "\x1b[0m";
const children = [];
let shuttingDown = false;

function forward(stream, out, prefix) {
  stream.setEncoding("utf8");
  let buffer = "";
  stream.on("data", (chunk) => {
    buffer += chunk;
    const lines = buffer.split("\n");
    buffer = lines.pop();
    for (const line of lines) out.write(`${prefix}${line}\n`);
  });
}

function run({ name, command, args }) {
  const prefix = `${COLORS[name]}[${name}]${RESET} `;
  const child = spawn(command, args, {
    stdio: ["ignore", "pipe", "pipe"],
    env: process.env,
  });
  forward(child.stdout, process.stdout, prefix);
  forward(child.stderr, process.stderr, prefix);
  child.on("exit", (code) => {
    console.error(`${prefix}terminó con código ${code ?? "?"}`);
    shutdown(code ?? 1);
  });
  return child;
}

function shutdown(code) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (!child.killed) child.kill("SIGTERM");
  }
  process.exit(code);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

for (const job of JOBS) children.push(run(job));
