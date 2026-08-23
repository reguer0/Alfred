import { z } from "zod";
import type { Db } from "@/lib/supabase/types";
import { NotFoundError } from "@/lib/http/errors";
import { moveTask } from "@/lib/tasks/service";
import type { Task } from "@/lib/types";
import type { ReplanMove } from "@/lib/replan/plan";

const moveSchema = z.object({
  taskId: z.uuid(),
  title: z.string(),
  oldStart: z.string().nullable(),
  oldEnd: z.string().nullable(),
  newStart: z.string(),
  newEnd: z.string(),
});

export const proposalPayloadSchema = z.object({
  moves: z.array(moveSchema),
  delayMinutes: z.number().int().min(0),
});

export interface StoredProposal {
  id: string;
  userId: string;
  chatId: string;
  payload: z.infer<typeof proposalPayloadSchema>;
}

/**
 * Guarda la propuesta para poder aplicarla cuando llegue el callback del
 * botón [Aceptar], en una petición distinta de la que la generó.
 */
export async function saveProposal(
  db: Db,
  input: { userId: string; chatId: string; payload: unknown }
): Promise<string> {
  const payload = proposalPayloadSchema.parse(input.payload);

  const { data, error } = await db
    .from("replan_proposals")
    .insert({
      user_id: input.userId,
      chat_id: input.chatId,
      payload,
    })
    .select("id")
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? "No se pudo guardar la propuesta");
  }

  return data.id;
}

export async function getProposal(
  db: Db,
  id: string,
  chatId: string
): Promise<StoredProposal> {
  const { data, error } = await db
    .from("replan_proposals")
    .select("*")
    .eq("id", id)
    .eq("chat_id", chatId)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }
  if (!data) {
    throw new NotFoundError("Esta propuesta ya no es válida");
  }

  return {
    id: data.id,
    userId: data.user_id,
    chatId: data.chat_id,
    payload: proposalPayloadSchema.parse(data.payload),
  };
}

export async function deleteProposal(db: Db, id: string): Promise<void> {
  const { error } = await db.from("replan_proposals").delete().eq("id", id);

  if (error) {
    throw new Error(error.message);
  }
}

/** Aplica los movimientos de la propuesta con el servicio normal de tareas. */
export async function applyProposalMoves(
  db: Db,
  userId: string,
  moves: ReplanMove[]
): Promise<Task[]> {
  const updated: Task[] = [];

  for (const move of moves) {
    updated.push(
      await moveTask(db, userId, move.taskId, {
        action: "move",
        newStart: new Date(move.newStart),
        newEnd: new Date(move.newEnd),
      })
    );
  }

  return updated;
}
