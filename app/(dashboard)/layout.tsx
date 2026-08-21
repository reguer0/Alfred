import type { ReactNode } from "react";
import { Sidebar } from "@/components/layout/sidebar";
import { RealtimeRefresher } from "@/components/dashboard/realtime-refresher";
import { getCurrentUser } from "@/lib/auth/session";

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();

  return (
    <div className="flex h-full min-h-screen">
      <Sidebar userEmail={user?.email} />
      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-4xl p-6">
          <RealtimeRefresher />
          {children}
        </div>
      </main>
    </div>
  );
}
