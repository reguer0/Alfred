import type { Metadata } from "next";
import { LoginForm } from "./_components/login-form";

export const metadata: Metadata = {
  title: "Acceder",
};

export default function LoginPage() {
  return (
    <div className="flex flex-col items-center gap-6">
      <span className="text-3xl font-semibold tracking-tight">Alfred</span>
      <LoginForm />
    </div>
  );
}
