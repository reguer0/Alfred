"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function RealtimeRefresher({ intervalSeconds = 60 }: { intervalSeconds?: number }) {
  const router = useRouter();

  useEffect(() => {
    const hasEnv = Boolean(
      process.env.NEXT_PUBLIC_SUPABASE_URL &&
        process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    );
    if (!hasEnv) return;

    const supabase = createClient();
    const channel = supabase
      .channel("alfred-dashboard")
      .on("postgres_changes", { event: "*", schema: "public", table: "tasks" }, () =>
        router.refresh()
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "events" }, () =>
        router.refresh()
      )
      .subscribe();

    const timer = setInterval(() => router.refresh(), intervalSeconds * 1000);

    return () => {
      clearInterval(timer);
      void supabase.removeChannel(channel);
    };
  }, [router, intervalSeconds]);

  return null;
}
