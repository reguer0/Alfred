import type { Task } from "@/lib/types";

export function normalizeForMatch(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  let previous = Array.from({ length: n + 1 }, (_, i) => i);

  for (let i = 1; i <= m; i += 1) {
    const current = [i];
    for (let j = 1; j <= n; j += 1) {
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
    previous = current;
  }

  return previous[n];
}

function tokensOf(value: string): Set<string> {
  return new Set(normalizeForMatch(value).split(" ").filter(Boolean));
}

/**
 * Puntuación de similitud entre dos títulos [0..1]:
 *  - distancia Levenshtein relativa (tolera typos: "aldred" ≈ "alfred")
 *  - contención de tokens ("ver f1" ≈ "ver la f1")
 */
export function titleSimilarity(a: string, b: string): number {
  const na = normalizeForMatch(a);
  const nb = normalizeForMatch(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;

  const lev =
    1 - levenshtein(na, nb) / Math.max(na.length, nb.length);

  let subset = 0;
  const ta = tokensOf(a);
  const tb = tokensOf(b);
  if (ta.size > 0 && tb.size > 0) {
    const [small, big] = ta.size <= tb.size ? [ta, tb] : [tb, ta];
    let contained = 0;
    for (const token of small) {
      if (big.has(token)) contained += 1;
    }
    if (contained === small.size) {
      subset = 0.7 + 0.15 * (small.size / big.size);
    }
  }

  return Math.max(lev, subset);
}

export interface SimilarTask {
  task: Task;
  score: number;
}

/** La tarea ACTIVA más parecida al título dado, si supera el umbral. */
export function findMostSimilarTask(
  tasks: Task[],
  title: string,
  threshold = 0.82,
  excludeTaskId?: string
): SimilarTask | null {
  let best: SimilarTask | null = null;

  for (const task of tasks) {
    if (excludeTaskId && task.id === excludeTaskId) continue;
    if (task.status !== "PENDING" && task.status !== "IN_PROGRESS") continue;

    const score = titleSimilarity(title, task.title);
    if (score >= threshold && (!best || score > best.score)) {
      best = { task, score };
    }
  }

  return best;
}
