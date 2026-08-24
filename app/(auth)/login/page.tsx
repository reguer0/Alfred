import type { Metadata } from "next";
import { AppLogo } from "@/components/layout/app-logo";
import { LoginForm } from "./_components/login-form";

export const metadata: Metadata = {
  title: "Acceder",
};

export default function LoginPage() {
  return (
    <div className="flex flex-col items-center gap-8">
      <div className="flex flex-col items-center gap-4">
        <AppLogo size={104} className="rounded-2xl" />
        <p className="font-heading text-4xl font-bold tracking-[0.22em]">ALFRED</p>
        <p className="text-sm text-muted-foreground">A su servicio, siempre.</p>
      </div>
      <LoginForm />
    </div>
  );
}
