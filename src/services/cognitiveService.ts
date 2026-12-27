import {
  BriefingWindowType,
  CognitiveBriefing,
  ResearchLoop,
  ResearchLoopFinding,
} from "../types";
import { apiFetch } from "./accessService";

export function buildLocalHabitSummary(): string {
  if (typeof window === "undefined") return "";
  try {
    const raw = localStorage.getItem("nexa_habits");
    if (!raw) return "";
    const habits = JSON.parse(raw);
    if (!Array.isArray(habits) || habits.length === 0) return "";
    const today = new Date().toISOString().split("T")[0];
    return habits
      .slice(0, 8)
      .map((h: any) => {
        const doneToday = Array.isArray(h.completedDays) && h.completedDays.includes(today);
        return `${h.name}: ${doneToday ? "Done today" : "Pending"} (${(h.completedDays || []).length} total days)`;
      })
      .join("; ");
  } catch {
    return "";
  }
}

export async function fetchCognitiveBriefings(): Promise<{
  briefings: CognitiveBriefing[];
  activeWindow: "morning" | "evening" | null;
  dueBriefingNeeded: boolean;
}> {
  const res = await apiFetch("/api/cognitive/briefings");
  if (!res.ok) {
    throw new Error("Could not load cognitive briefings.");
  }
  return res.json();
}

export async function generateCognitiveBriefing(
  windowTypeOrOpts:
    | BriefingWindowType
    | { windowType: BriefingWindowType; habitSummary?: string; gmailSummary?: string | null } = "on_demand",
  extras?: { habitSummary?: string; gmailSummary?: string | null }
): Promise<CognitiveBriefing> {
  const opts =
    typeof windowTypeOrOpts === "string"
      ? { windowType: windowTypeOrOpts, ...(extras || {}) }
      : windowTypeOrOpts;

  const res = await apiFetch("/api/cognitive/briefings/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      windowType: opts.windowType || "on_demand",
      habitSummary: opts.habitSummary ?? buildLocalHabitSummary(),
      gmailSummary: opts.gmailSummary ?? "",
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || "Failed to generate briefing");
  }
  const data = await res.json();
  return data.briefing;
}

export async function dismissCognitiveBriefing(id: string): Promise<void> {
  await apiFetch(`/api/cognitive/briefings/${encodeURIComponent(id)}/dismiss`, {
    method: "POST",
  });
}

export async function fetchResearchLoops(): Promise<ResearchLoop[]> {
  const res = await apiFetch("/api/cognitive/research-loops");
  if (!res.ok) {
    throw new Error("Could not load autonomous research loops.");
  }
  const data = await res.json();
  return Array.isArray(data?.loops) ? data.loops : [];
}

export async function createResearchLoop(payload: {
  topic: string;
  objective?: string;
  intervalMinutes?: number;
  autoArchiveToMemory?: boolean;
  runImmediately?: boolean;
}): Promise<{ loop: ResearchLoop; runWarning?: string }> {
  const res = await apiFetch("/api/cognitive/research-loops", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || "Failed to create research loop");
  }
  return res.json();
}

export async function updateResearchLoop(
  id: string,
  patch: Partial<ResearchLoop>
): Promise<ResearchLoop> {
  const res = await apiFetch(`/api/cognitive/research-loops/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || "Failed to update research loop");
  }
  const data = await res.json();
  return data.loop;
}

export async function runResearchLoopNow(
  id: string
): Promise<{ loop: ResearchLoop; finding: ResearchLoopFinding }> {
  const res = await apiFetch(`/api/cognitive/research-loops/${encodeURIComponent(id)}/run`, {
    method: "POST",
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || "Research execution failed");
  }
  return res.json();
}

export async function deleteResearchLoop(id: string): Promise<void> {
  await apiFetch(`/api/cognitive/research-loops/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}
