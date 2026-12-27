// src/services/notepadSyncService.ts
// Universal Notepad Access and Synchronization Protocol:
// Passive real-time monitoring, category indexing (Notes, Prompts, Code Snippets, Quotes),
// and zero-friction contextual recall for Chat and Live Voice agents.

export type NotepadEntryCategory = "code" | "prompt" | "quote" | "notes";

export interface IndexedNotepadBlock {
  id: string;
  category: NotepadEntryCategory;
  title: string;
  content: string;
  keywords: string[];
  lineStart: number;
  lineEnd: number;
}

export interface NotepadSyncSnapshot {
  rawText: string;
  activeMode: "code" | "prompt" | "notes";
  updatedAt: string;
  lineCount: number;
  wordCount: number;
  charCount: number;
  categoriesDetected: NotepadEntryCategory[];
  blocks: IndexedNotepadBlock[];
  recentVersions: Array<{ timestamp: string; summary: string; charCount: number }>;
}

const RAW_STORAGE_KEY = "nexa_notepad_content_v1";
const INDEX_STORAGE_KEY = "nexa_notepad_index_v1";
const MODE_STORAGE_KEY = "nexa_notepad_mode_v1";

function detectBlockCategory(text: string, fallbackMode: "code" | "prompt" | "notes"): NotepadEntryCategory {
  const t = text.trim();
  if (!t) return fallbackMode;

  if (
    /^```/.test(t) ||
    /\b(function|const|let|var|import|export|class|interface|async|await|return|def\s+\w+|SELECT\s+.+\s+FROM|app\.(get|post))\b/.test(t) ||
    /[{};]\s*$/.test(t)
  ) {
    return "code";
  }

  if (
    /^(?:#+\s*.*prompt|role:|objective:|constraints:|instructions:|system\s*directive:|agent:)/im.test(t)
  ) {
    return "prompt";
  }

  if (
    /^["“'‘].+["”'’]\s*(?:[-—–~]\s*.+)?$/m.test(t) ||
    /^>\s+.+/m.test(t) ||
    /\bquote\b:/i.test(t)
  ) {
    return "quote";
  }

  return fallbackMode;
}

function extractKeywords(text: string): string[] {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9_\u0900-\u097f\s]/gi, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3);
  const stop = new Set(["the", "and", "for", "with", "this", "that", "from", "are", "you", "your", "have", "will"]);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const w of words) {
    if (!stop.has(w) && !seen.has(w)) {
      seen.add(w);
      out.push(w);
      if (out.length >= 16) break;
    }
  }
  return out;
}

function indexNotepadBlocks(rawText: string, activeMode: "code" | "prompt" | "notes"): IndexedNotepadBlock[] {
  const trimmed = (rawText || "").trim();
  if (!trimmed) return [];

  const chunks = trimmed.split(/\n{2,}/).filter((c) => c.trim().length > 0);
  const blocks: IndexedNotepadBlock[] = [];
  let runningLine = 1;

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const lineCount = chunk.split("\n").length;
    const firstLine = chunk.split("\n")[0].replace(/^[#/>\s*-]+/, "").trim();
    const category = detectBlockCategory(chunk, activeMode);
    blocks.push({
      id: `np_blk_${i + 1}`,
      category,
      title: (firstLine || `${category.toUpperCase()} Section ${i + 1}`).slice(0, 72),
      content: chunk.trim(),
      keywords: extractKeywords(chunk),
      lineStart: runningLine,
      lineEnd: runningLine + lineCount - 1,
    });
    runningLine += lineCount + 1;
  }

  return blocks;
}

class NotepadSyncService {
  private memorySnapshot: NotepadSyncSnapshot | null = null;

  public getActiveMode(): "code" | "prompt" | "notes" {
    if (typeof window === "undefined") return "notes";
    try {
      const m = localStorage.getItem(MODE_STORAGE_KEY);
      if (m === "code" || m === "prompt" || m === "notes") return m;
    } catch {}
    return "notes";
  }

  public setActiveMode(mode: "code" | "prompt" | "notes"): void {
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(MODE_STORAGE_KEY, mode);
      } catch {}
    }
    const current = this.getSnapshot();
    this.syncLiveContent(current.rawText, mode);
  }

  public syncLiveContent(rawText: string, modeOverride?: "code" | "prompt" | "notes"): NotepadSyncSnapshot {
    const text = String(rawText || "");
    const activeMode = modeOverride || this.getActiveMode();
    const blocks = indexNotepadBlocks(text, activeMode);
    const categoriesDetected = Array.from(new Set(blocks.map((b) => b.category)));
    const lines = text ? text.split("\n").length : 0;
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    const nowIso = new Date().toISOString();

    const prev = this.getSnapshot();
    const recentVersions = [...(prev.recentVersions || [])];
    const lastVer = recentVersions[recentVersions.length - 1];
    if (text.trim() && (!lastVer || Math.abs(lastVer.charCount - text.length) >= 24)) {
      recentVersions.push({
        timestamp: nowIso,
        summary: text.trim().split("\n")[0].slice(0, 80),
        charCount: text.length,
      });
      if (recentVersions.length > 8) recentVersions.shift();
    }

    const snapshot: NotepadSyncSnapshot = {
      rawText: text,
      activeMode,
      updatedAt: nowIso,
      lineCount: lines,
      wordCount: words,
      charCount: text.length,
      categoriesDetected,
      blocks,
      recentVersions,
    };

    this.memorySnapshot = snapshot;

    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(RAW_STORAGE_KEY, text);
        localStorage.setItem(INDEX_STORAGE_KEY, JSON.stringify(snapshot));
        window.dispatchEvent(new CustomEvent("nexa-notepad-synced", { detail: snapshot }));
      } catch {}
    }

    return snapshot;
  }

  public getSnapshot(): NotepadSyncSnapshot {
    if (typeof window !== "undefined") {
      try {
        const liveRaw = localStorage.getItem(RAW_STORAGE_KEY) || "";
        const storedIdx = localStorage.getItem(INDEX_STORAGE_KEY);
        if (storedIdx) {
          const parsed = JSON.parse(storedIdx) as NotepadSyncSnapshot;
          if (parsed && parsed.rawText === liveRaw) {
            this.memorySnapshot = parsed;
            return parsed;
          }
        }
        if (liveRaw || !this.memorySnapshot) {
          return this.syncLiveContent(liveRaw, this.getActiveMode());
        }
      } catch {}
    }

    if (this.memorySnapshot) return this.memorySnapshot;
    return {
      rawText: "",
      activeMode: "notes",
      updatedAt: new Date().toISOString(),
      lineCount: 0,
      wordCount: 0,
      charCount: 0,
      categoriesDetected: [],
      blocks: [],
      recentVersions: [],
    };
  }

  public retrieveNotepadContext(query?: string, maxChars: number = 5500): {
    hasContent: boolean;
    activeMode: string;
    categoriesDetected: NotepadEntryCategory[];
    content: string;
    matchedBlocks: IndexedNotepadBlock[];
  } {
    const snap = this.getSnapshot();
    const raw = (snap.rawText || "").trim();
    if (!raw) {
      return {
        hasContent: false,
        activeMode: snap.activeMode,
        categoriesDetected: [],
        content: "",
        matchedBlocks: [],
      };
    }

    const q = (query || "").toLowerCase().trim();
    if (!q || raw.length <= maxChars) {
      return {
        hasContent: true,
        activeMode: snap.activeMode,
        categoriesDetected: snap.categoriesDetected,
        content: raw.slice(0, maxChars),
        matchedBlocks: snap.blocks,
      };
    }

    const qTokens = q.split(/\s+/).filter((w) => w.length >= 3);
    const scored = snap.blocks
      .map((blk) => {
        let score = 0;
        const lowerBlk = blk.content.toLowerCase();
        if (q.includes(blk.category)) score += 4;
        for (const tok of qTokens) {
          if (lowerBlk.includes(tok)) score += 3;
          if (blk.keywords.includes(tok)) score += 2;
        }
        return { blk, score };
      })
      .sort((a, b) => b.score - a.score);

    const matchedBlocks = scored.filter((s) => s.score > 0).map((s) => s.blk);
    const ordered = matchedBlocks.length > 0 ? matchedBlocks : snap.blocks;
    const excerpt = ordered
      .map((b) => `[${b.category.toUpperCase()} • L${b.lineStart}-${b.lineEnd}] ${b.title}\n${b.content}`)
      .join("\n\n")
      .slice(0, maxChars);

    return {
      hasContent: true,
      activeMode: snap.activeMode,
      categoriesDetected: snap.categoriesDetected,
      content: excerpt,
      matchedBlocks,
    };
  }

  public formatNotepadForPrompt(query?: string, modeOverride?: string, maxChars: number = 6000): string {
    const res = this.retrieveNotepadContext(query, maxChars);
    if (!res.hasContent) return "";
    const modeLabel = modeOverride || res.activeMode;
    const cats = res.categoriesDetected.length > 0 ? res.categoriesDetected.join(", ") : modeLabel;
    return `\nUNIVERSAL NOTEPAD ACCESS & LIVE SYNC (mode: ${modeLabel} | categories: ${cats}):\n"""\n${res.content}\n"""\nBhavik's Notepad is continuously synced in real time (notes, prompts, code snippets, quotes). Use this context directly whenever relevant, and wrap any proposed Notepad replacement inside [NOTEPAD_START] and [NOTEPAD_END] tags.\n`;
  }
}

export const notepadSyncService = new NotepadSyncService();
