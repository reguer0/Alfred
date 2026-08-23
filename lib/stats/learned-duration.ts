import type { Task } from "@/lib/types";

/**
 * Aprendizaje de tiempos (guia.txt §30): compara lo que el usuario
 * estima con lo que realmente tarda en tareas parecidas ya completadas,
 * y sugiere ajustar la duración cuando la desviación es significativa.
 *
 * Tiempo real = completedAt - scheduledStart (misma convención que
 * lib/stats/compute.ts).
 */

export interface DurationSuggestion {
  sampleSize: number;
  estimatedMinutes: number;
  suggestedMinutes: number;
}

const DEFAULT_MIN_SAMPLES = 3;
const SIGNIFICANT_DEVIATION = 0.2;
const ROUND_TO_MINUTES = 5;
const FALLBACK_ESTIMATE_MINUTES = 30;

function normalize(text: string): string {
  return text.toLowerCase().trim();
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const even = sorted.length % 2 === 0;
  return even ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
}

function roundToStep(minutes: number): number {
  return Math.max(
    ROUND_TO_MINUTES,
    Math.round(minutes / ROUND_TO_MINUTES) * ROUND_TO_MINUTES
  );
}

function matchesHint(taskTitle: string, hintWords: string[]): boolean {
  const title = normalize(taskTitle);
  return hintWords.every((word) => title.includes(word));
}

/**
 * Sugiere una duración para una tarea nueva a partir del historial de
 * tareas completadas cuyo título contiene todas las palabras del texto
 * dado. Devuelve null si no hay muestra suficiente o si la desviación
 * respecto a lo estimado no es significativa.
 */
export function suggestDuration(
  hintText: string,
  tasks: Task[],
  options?: { minSamples?: number }
): DurationSuggestion | null {
  const hintWords = normalize(hintText).split(/\s+/).filter((word) => word.length > 2);

  if (hintWords.length === 0) {
    return null;
  }

  const minSamples = options?.minSamples ?? DEFAULT_MIN_SAMPLES;

  const realMinutes: number[] = [];
  const estimatedMinutes: number[] = [];

  for (const task of tasks) {
    if (
      task.status !== "COMPLETED" ||
      !task.completedAt ||
      !task.scheduledStart ||
      !matchesHint(task.title, hintWords)
    ) {
      continue;
    }

    const real =
      new Date(task.completedAt).getTime() -
      new Date(task.scheduledStart).getTime();

    if (real <= 0 || real > 24 * 60 * 60_000) {
      continue;
    }

    realMinutes.push(Math.round(real / 60_000));
    estimatedMinutes.push(task.estimatedMinutes ?? FALLBACK_ESTIMATE_MINUTES);
  }

  if (realMinutes.length < minSamples) {
    return null;
  }

  const suggested = roundToStep(median(realMinutes));
  const estimated = roundToStep(median(estimatedMinutes));

  if (estimated <= 0 || Math.abs(suggested / estimated - 1) < SIGNIFICANT_DEVIATION) {
    return null;
  }

  return {
    sampleSize: realMinutes.length,
    estimatedMinutes: estimated,
    suggestedMinutes: suggested,
  };
}
