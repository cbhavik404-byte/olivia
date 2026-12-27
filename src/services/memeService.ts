import { MemeResult } from "../types";
import { apiFetch } from "./accessService";

export interface MemeSearchResponse {
  topic: string;
  memes: MemeResult[];
  error?: string;
}

export function isMemeSearchIntent(text: string): boolean {
  const lower = (text || "").toLowerCase().trim();
  if (!lower) return false;
  if (/\b(?:stop\s+meme|close\s+meme|hide\s+meme|dismiss\s+meme)\b/i.test(lower)) {
    return false;
  }
  return (
    /\b(?:find|search|show|fetch|get|send|bring|look\s+up)\b.*\bmemes?\b/i.test(lower) ||
    /\bmemes?\s+(?:dhoondh|dhundh|dikhao|batao|bhejo|lao|find|search|about|on|for)\b/i.test(lower) ||
    /\b(?:trending|funny|viral|latest|desi|indian|cricket|coding|husband\s+wife|couple|relatable)\s+memes?\b/i.test(lower) ||
    /^(?:meme|memes|any\s+meme|tell\s+me\s+a\s+meme|meme\s+dikhao)$/i.test(lower)
  );
}

export function extractMemeSearchTopic(text: string): string {
  const cleaned = (text || "")
    .replace(/\b(?:oliviya|olivia|nexa|please|pls|bro|yaar|can you|could you|and react(?: on it| to it)?|react(?: on it| to it)?|laugh(?: on it)?|find(?: me)?|search(?: for)?|show(?: me)?|fetch(?: me)?|get(?: me)?|send(?: me)?|bring(?: me)?|dikhao|dhundh(?:o)?|dhoondh(?:o)?|bhejo|lao|batao|some|a|the|about|on|for|meme|memes)\b/gi, " ")
    .replace(/[?!.,]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
  return cleaned.length >= 2 ? cleaned : "trending relatable indian and global memes";
}

export async function searchMemesOnline(
  topic: string,
  count: number = 3,
  personaName: string = "Oliviya"
): Promise<MemeSearchResponse> {
  const safeTopic = (topic || "").trim() || "trending relatable memes";
  try {
    const res = await apiFetch("/api/gemini/memes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topic: safeTopic, count, personaName }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        topic: safeTopic,
        memes: [],
        error: data?.error || `Meme search failed (${res.status})`,
      };
    }
    const memes: MemeResult[] = Array.isArray(data?.memes) ? data.memes : [];
    return {
      topic: data?.topic || safeTopic,
      memes,
      error: memes.length === 0 ? data?.error || "No memes found for that topic." : undefined,
    };
  } catch (err: any) {
    return {
      topic: safeTopic,
      memes: [],
      error: err?.message || "Network error searching memes.",
    };
  }
}
