import { NexaMemory } from "../types";
import { nexaMemoryStorage } from "./nexaMemoryStorage";
import { apiFetch } from "./accessService";

function tokenize(text: string): string[] {
  return (text || "")
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097F\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 2);
}

class MemoryRecallEngine {
  private lastSyncedCount = -1;

  public async retrieveRelevant(query: string, limit: number = 8): Promise<NexaMemory[]> {
    const cleanQuery = (query || "").trim();
    const localAll = await nexaMemoryStorage.getAll().catch(() => [] as NexaMemory[]);
    const resultsMap = new Map<string, { mem: NexaMemory; score: number }>();

    const queryTokens = new Set(tokenize(cleanQuery));
    const lowerQ = cleanQuery.toLowerCase();
    const isHistoryRecallQuery =
      /\b(year|month|week|before|earlier|previous|remember|yaad|project|told you|bataya tha|hamne|humne)\b/i.test(lowerQ);

    for (const mem of localAll) {
      let score = mem.verificationStatus === "UserVerified" ? 0.35 : 0.15;
      if (mem.tier === "identity" || mem.category === "Identity") score += 0.25;
      if (mem.tier === "project" || mem.category === "Active") score += 0.2;

      const haystack = `${mem.title} ${mem.content} ${(mem.tags || []).join(" ")} ${mem.projectName || ""}`.toLowerCase();
      if (cleanQuery && haystack.includes(lowerQ)) {
        score += 1.4;
      }

      if (queryTokens.size > 0) {
        const memTokens = new Set(tokenize(haystack));
        let overlap = 0;
        for (const qt of queryTokens) {
          if (memTokens.has(qt)) overlap++;
        }
        score += (overlap / Math.max(1, queryTokens.size)) * 1.5;
      }

      if (isHistoryRecallQuery && (mem.category === "Active" || mem.category === "Milestones" || mem.category === "Identity")) {
        score += 0.3;
      }

      resultsMap.set(mem.id, { mem, score });
    }

    // Query backend semantic vector store if reachable
    if (cleanQuery) {
      try {
        const res = await apiFetch("/api/memory/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: cleanQuery, limit }),
        });
        if (res.ok) {
          const data = await res.json();
          const serverMatches: NexaMemory[] = Array.isArray(data?.memories) ? data.memories : [];
          for (let i = 0; i < serverMatches.length; i++) {
            const sm = serverMatches[i];
            if (!sm || !sm.id) continue;
            const semanticBoost = 1.6 - i * 0.1;
            const prev = resultsMap.get(sm.id);
            resultsMap.set(sm.id, {
              mem: sm,
              score: Math.max(prev?.score || 0, semanticBoost) + 0.5,
            });
          }
        }
      } catch {
        // Fallback to local indexed scores silently
      }
    }

    const sorted = Array.from(resultsMap.values())
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((entry) => entry.mem);

    return sorted;
  }

  public formatForPrompt(memories: NexaMemory[]): string {
    if (!memories || memories.length === 0) return "";
    const lines = memories.map((m) => {
      const dateStr = m.createdAt ? new Date(m.createdAt).toLocaleDateString() : "";
      const tagStr = m.tags?.length ? ` [${m.tags.slice(0, 4).join(", ")}]` : "";
      return `• [${m.category}${dateStr ? ` • ${dateStr}` : ""}] ${m.title}: ${m.content}${tagStr}`;
    });

    return `==================================================
SEMANTIC LONG-TERM MEMORY RECALL (CONTINUOUS ACROSS RELOADS & SESSIONS):
If Bhavik asks about any past project, conversation, or thing he told you days/months/years ago, connect directly to these verified memories immediately without saying you forgot:
${lines.join("\n")}
==================================================`;
  }

  public async syncAllToServer(): Promise<void> {
    try {
      const localAll = await nexaMemoryStorage.getAll();
      if (localAll.length === 0 || localAll.length === this.lastSyncedCount) return;

      const existingMap = new Map<string, { title: string; content: string }>();
      try {
        const res = await apiFetch("/api/memory");
        if (!res.ok) return;
        const data = await res.json();
        const serverList = Array.isArray(data?.memories) ? data.memories : [];
        for (const sm of serverList) {
          if (sm?.id) {
            existingMap.set(sm.id, {
              title: String(sm.title || "").trim(),
              content: String(sm.content || "").trim(),
            });
          }
        }
      } catch {
        return;
      }

      for (const mem of localAll.slice(0, 80)) {
        const prev = existingMap.get(mem.id);
        if (
          prev &&
          prev.title === String(mem.title || "").trim() &&
          prev.content === String(mem.content || "").trim()
        ) {
          continue;
        }
        await apiFetch("/api/memory", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(mem),
        }).catch(() => {});
      }
      this.lastSyncedCount = localAll.length;
    } catch {}
  }
}

export const memoryRecallEngine = new MemoryRecallEngine();
