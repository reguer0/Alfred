"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, ChartColumn, ListTodo, LogOut, Settings, Sun } from "lucide-react";
import { cn } from "@/lib/utils";
import { AppLogo } from "@/components/layout/app-logo";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { signOutAction } from "@/lib/auth/actions";

const NAV_ITEMS = [
  { href: "/hoy", label: "Hoy", icon: Sun },
  { href: "/calendario", label: "Calendario", icon: CalendarDays },
  { href: "/tareas", label: "Tareas", icon: ListTodo },
  { href: "/estadisticas", label: "Estadísticas", icon: ChartColumn },
  { href: "/configuracion", label: "Configuración", icon: Settings },
] as const;

interface SidebarProps {
  userEmail?: string | null;
}

export function Sidebar({ userEmail }: SidebarProps) {
  const pathname = usePathname();

  return (
    <aside className="flex w-56 shrink-0 flex-col border-r bg-sidebar">
      <div className="flex h-16 items-center gap-3 border-b px-5">
        <AppLogo size={38} />
        <div className="leading-tight">
          <p className="font-heading text-lg font-semibold tracking-[0.18em]">
            ALFRED
          </p>
          <p className="text-[11px] text-muted-foreground">A su servicio, señor</p>
        </div>
      </div>
      <nav className="flex flex-1 flex-col gap-1 p-3">
        {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const isActive = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                "flex items-center gap-3 rounded-md border-l-2 px-3 py-2 text-sm font-medium transition-colors",
                isActive
                  ? "border-primary bg-sidebar-accent text-primary"
                  : "border-transparent text-muted-foreground hover:bg-sidebar-accent/50 hover:text-sidebar-accent-foreground"
              )}
            >
              <Icon className="size-4" />
              {label}
            </Link>
          );
        })}
      </nav>
      {userEmail && (
        <div className="p-3">
          <Separator className="mb-3" />
          <p
            className="mb-2 truncate px-3 text-xs text-muted-foreground"
            title={userEmail}
          >
            {userEmail}
          </p>
          <form action={signOutAction}>
            <Button
              type="submit"
              variant="ghost"
              size="sm"
              className="w-full justify-start gap-3 px-3 text-muted-foreground"
            >
              <LogOut className="size-4" />
              Salir
            </Button>
          </form>
        </div>
      )}
    </aside>
  );
}
