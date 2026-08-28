import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EventList } from "@/components/events/event-list";
import { TaskList } from "@/components/tasks/task-list";
import { getCurrentUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { listEvents } from "@/lib/events/service";
import { listTasks } from "@/lib/tasks/service";

export const metadata: Metadata = {
  title: "Tareas",
};

export default async function TareasPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const db = await createClient();
  const [tasks, events] = await Promise.all([
    listTasks(db, user.id),
    listEvents(db, user.id),
  ]);

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <div>
        <h1 className="font-heading page-header text-2xl font-semibold tracking-wide">Tareas y eventos</h1>
        <p className="text-sm text-muted-foreground">
          Crea, edita, completa, pospone o cancela. Todo se sincroniza con Telegram.
        </p>
      </div>

      <Tabs defaultValue="tasks">
        <TabsList>
          <TabsTrigger value="tasks">Tareas ({tasks.length})</TabsTrigger>
          <TabsTrigger value="events">Eventos ({events.length})</TabsTrigger>
        </TabsList>
        <TabsContent value="tasks" className="mt-4">
          <TaskList tasks={tasks} />
        </TabsContent>
        <TabsContent value="events" className="mt-4">
          <EventList events={events} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
