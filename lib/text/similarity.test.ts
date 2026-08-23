import { describe, expect, it } from "vitest";

import { findMostSimilarTask, titleSimilarity } from "@/lib/text/similarity";
import type { Task } from "@/lib/types";

function task(title: string, status: Task["status"] = "PENDING"): Task {
  return {
    id: title,
    userId: "u",
    title,
    description: null,
    status,
    kind: "task",sourceTemplateId: null,
    estimatedMinutes: 30,
    scheduledStart: null,
    scheduledEnd: null,
    deadline: null,
    priority: "MEDIUM",
    recurrence: null,
    createdAt: "",
    completedAt: null,
    cancelledAt: null,
  };
}

describe("titleSimilarity", () => {
  it("detecta typos", () => {
    expect(titleSimilarity("mejorar aldred", "mejorar alfred")).toBeGreaterThan(0.82);
  });

  it("detecta contención de tokens", () => {
    expect(titleSimilarity("ver f1", "ver ahora la f1")).toBeGreaterThan(0.7);
  });

  it("rechaza títulos distintos", () => {
    expect(titleSimilarity("comprar pan", "llamar al dentista")).toBeLessThan(0.5);
  });
});

describe("findMostSimilarTask", () => {
  const tasks = [
    task("mejorar alfred"),
    task("ver la f1"),
    task("vieja compra", "COMPLETED"),
  ];

  it("encuentra el match con typo y evita completadas", () => {
    const hit = findMostSimilarTask(tasks, "me pongo con mejorar aldred".replace("me pongo con ", ""));
    expect(hit?.task.title).toBe("mejorar alfred");
  });

  it("no crea falsos positivos", () => {
    expect(findMostSimilarTask(tasks, "estudiar francés")).toBeNull();
  });
});
