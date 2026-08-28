"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { credentialsSchema } from "@/lib/auth/schemas";

export interface AuthFormState {
  error?: string;
  message?: string;
}

export async function signInAction(
  _prevState: AuthFormState | null,
  formData: FormData
): Promise<AuthFormState> {
  const parsed = credentialsSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos no válidos" };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error) {
    if (error.message.toLowerCase().includes("not confirmed")) {
      return {
        error:
          "Tu email aún no está confirmado. Revisa tu bandeja de entrada y sigue el enlace de verificación.",
      };
    }
    return { error: "Email o contraseña incorrectos" };
  }

  redirect("/calendario");
}

export async function signUpAction(
  _prevState: AuthFormState | null,
  formData: FormData
): Promise<AuthFormState> {
  const parsed = credentialsSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos no válidos" };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp(parsed.data);

  if (data?.user && !data.session) {
    return {
      message: "Cuenta creada. Revisa tu email para confirmarla antes de entrar.",
    };
  }

  if (error) {
    if (error.message.toLowerCase().includes("already registered")) {
      return { error: "Ese email ya está registrado. Inicia sesión." };
    }
    return { error: "No se pudo crear la cuenta" };
  }

  redirect("/calendario");
}

export async function signOutAction(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
