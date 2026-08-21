"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { apiFetch } from "@/lib/api-client";

interface TelegramLinkCardProps {
  botUsername: string;
  linkedChatId: string | null;
}

export function TelegramLinkCard({ botUsername, linkedChatId }: TelegramLinkCardProps) {
  const router = useRouter();
  const [code, setCode] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function generateCode() {
    setPending(true);
    setError(null);

    try {
      const response = await apiFetch<{ code: string }>("/api/telegram/link", {
        method: "POST",
      });
      setCode(response.code);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Error inesperado");
    } finally {
      setPending(false);
    }
  }

  async function unlink() {
    setPending(true);
    setError(null);

    try {
      await apiFetch("/api/telegram/link", { method: "DELETE" });
      setCode(null);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Error inesperado");
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Telegram</CardTitle>
        <CardDescription>
          {linkedChatId
            ? "Cuenta vinculada: puedes hablar con Alfred desde Telegram."
            : "Vincula tu cuenta para hablar con Alfred desde Telegram."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {linkedChatId ? (
          <Button type="button" variant="outline" onClick={unlink} disabled={pending}>
            Desvincular
          </Button>
        ) : (
          <>
            {code ? (
              <div className="space-y-4">
                <div className="space-y-1 text-sm" role="note">
                  <p className="font-medium">Cómo usar el bot de Telegram:</p>
                  <p>
                    1. Abre Telegram y busca{" "}
                    <span className="font-mono font-semibold">@{botUsername}</span>.
                  </p>
                  <p>2. Pulsa Iniciar y envíale el comando que aparece abajo.</p>
                  <p>
                    3. El bot confirmará la vinculación y desde ese momento podrá
                    gestionar tus tareas y eventos: prueba con «¿qué tengo hoy?»
                    o «añade estudiar mañana a las 18 durante una hora».
                  </p>
                </div>
                <div className="space-y-2 text-sm">
                  <p>Comando a enviar:</p>
                  <p className="rounded-md border bg-muted px-3 py-2 font-mono text-base">
                    /start {code}
                  </p>
                  <p className="text-muted-foreground">
                    El código caduca al usarse o al generar uno nuevo.
                  </p>
                </div>
              </div>
            ) : (
              <Button type="button" onClick={generateCode} disabled={pending}>
                {pending ? "Generando…" : "Generar código de vinculación"}
              </Button>
            )}
          </>
        )}

        {error && <p className="text-sm text-destructive">{error}</p>}
      </CardContent>
    </Card>
  );
}
