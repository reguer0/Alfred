"use client";

import { useActionState, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { signInAction, signUpAction } from "@/lib/auth/actions";

type Mode = "sign-in" | "sign-up";

const MODE_LABELS: Record<Mode, { title: string; description: string; submit: string }> = {
  "sign-in": {
    title: "Acceder",
    description: "Entra en tu cuenta de Alfred",
    submit: "Entrar",
  },
  "sign-up": {
    title: "Crear cuenta",
    description: "Regístrate para empezar a usar Alfred",
    submit: "Crear cuenta",
  },
};

export function LoginForm() {
  const [mode, setMode] = useState<Mode>("sign-in");
  const action = mode === "sign-in" ? signInAction : signUpAction;
  const [state, formAction, isPending] = useActionState(action, null);

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle className="text-2xl">{MODE_LABELS[mode].title}</CardTitle>
        <CardDescription>{MODE_LABELS[mode].description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form action={formAction} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="tu@email.com"
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">Contraseña</Label>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
              minLength={8}
              required
            />
          </div>

          {state?.error && (
            <Alert variant="destructive">
              <AlertDescription>{state.error}</AlertDescription>
            </Alert>
          )}
          {state?.message && (
            <Alert>
              <AlertDescription>{state.message}</AlertDescription>
            </Alert>
          )}

          <Button type="submit" className="w-full" disabled={isPending}>
            {isPending ? "Un momento…" : MODE_LABELS[mode].submit}
          </Button>
        </form>

        <Separator />

        <Button
          type="button"
          variant="ghost"
          className="w-full"
          onClick={() => setMode(mode === "sign-in" ? "sign-up" : "sign-in")}
        >
          {mode === "sign-in"
            ? "¿No tienes cuenta? Regístrate"
            : "¿Ya tienes cuenta? Entra"}
        </Button>
      </CardContent>
    </Card>
  );
}
