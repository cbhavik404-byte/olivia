import { apiFetch } from "./accessService";
import { getGeminiClient } from "./aiClient";
import { GEMINI_MODELS } from "../config/modelRegistry";

export function isWebSearchIntent(query: string, _mode?: string): boolean {
  const lower = (query || "").toLowerCase().trim();
  if (!lower) return false;
  if (lower.length < 4) return false;

  const explicitSearchTriggers = [
    /\b(?:search|google|look\s+up|find\s+online|web\s+search|live\s+price|stock\s+price|weather\s+in|latest\s+news|today'?s\s+news|breaking\s+news|current\s+score|who\s+won|release\s+date)\b/i,
    /\b(?:latest|2025|2026|2027|right\s+now|live\s+update|today)\b/i,
    /\b(?:verify|fact\s*check|source\s+link)\b/i,
  ];
  return explicitSearchTriggers.some((re) => re.test(lower));
}

export async function fastWebSearch(
  query: string,
  maxWords: number = 90,
  isDeep: boolean = false
): Promise<string> {
  const clean = (query || "").trim();
  if (!clean) return "";

  try {
    const res = await apiFetch("/api/gemini/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query: clean,
        maxTokens: isDeep ? 900 : Math.max(180, maxWords * 2),
        isChapterOrDeepSearch: isDeep,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.resultText) {
        return String(data.resultText).trim();
      }
    }
    if (res.status === 429) {
      return `Live search quota is temporarily busy for "${clean}". Please wait a moment and try again.`;
    }
  } catch {}

  try {
    const ai = getGeminiClient();
    const fallback = await ai.models.generateContent({
      model: GEMINI_MODELS.TEXT_FAST,
      contents: `Give a crisp, accurate answer under ${maxWords} words for: "${clean}"`,
    });
    return String(fallback.text || "").trim();
  } catch {
    return `Could not reach live search right now for "${clean}".`;
  }
}

export async function multiSourceIntelligenceSearch(query: string): Promise<{
  formattedOutput: string;
  sources: Array<{ title: string; url: string }>;
}> {
  const clean = (query || "").trim();
  if (!clean) return { formattedOutput: "", sources: [] };

  try {
    const res = await apiFetch("/api/gemini/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query: clean,
        maxTokens: 900,
        isChapterOrDeepSearch: true,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      const chunks: any[] = Array.isArray(data?.groundingChunks) ? data.groundingChunks : [];
      const sources = chunks
        .map((c) => ({
          title: c?.web?.title || "Verified Source",
          url: c?.web?.uri || "",
        }))
        .filter((s) => Boolean(s.url));

      const sourceLine =
        sources.length > 0
          ? `\n\nSources:\n${sources
              .slice(0, 4)
              .map((s) => `- ${s.title}: ${s.url}`)
              .join("\n")}`
          : "";

      return {
        formattedOutput: `${String(data?.resultText || "").trim()}${sourceLine}`.trim(),
        sources,
      };
    }
    if (res.status === 429) {
      return {
        formattedOutput: `Live search quota is temporarily busy for "${clean}". Please wait a moment and try again.`,
        sources: [],
      };
    }
  } catch {}

  return {
    formattedOutput: `Could not reach live search right now for "${clean}".`,
    sources: [],
  };
}
