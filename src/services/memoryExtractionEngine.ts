// src/services/memoryExtractionEngine.ts
// AI Memory Extraction Engine for NEXA
// Uses heuristic pre-filtering, duplicate detection, and structured Gemini extraction to extract high-value memories.

import { nexaMemoryStorage } from "./nexaMemoryStorage";
import { getGeminiClient } from "./aiClient";
import { NexaMemory, MemoryExtractionResult, MemoryCategory, MemoryStatus } from "../types";
import { GEMINI_MODELS } from "../config/modelRegistry";

const LOW_VALUE_PATTERNS = [
  /^(hi|hello|hey|sup|yo|good morning|good afternoon|good evening|good night)[\s!.]*$/i,
  /^(ok|okay|k|cool|nice|great|awesome|sure|fine|thanks|thank you|thx|bye|goodbye|see ya)[\s!.]*$/i,
  /^(what time is it|what is the weather|tell me a joke|flip a coin|roll a dice)[\s!.]*$/i,
  /headache|head is paining|brain is paining|head pain|not feeling well|feeling sick/i,
];

const EXPLICIT_SAVE_PATTERNS = [
  /(?:remember\s+(?:this|that)|save\s+(?:this|that)\s+in\s+(?:your\s+)?memory|don'?t\s+forget\s+(?:this|that)|keep\s+(?:this|that)\s+for\s+future|add\s+(?:this|that)\s+to\s+(?:my\s+)?memory)/i,
  /^remember[:\s]/i,
  /^save to memory[:\s]/i,
];

const QUESTION_OR_CHAT_START =
  /^(?:what|why|how|when|where|who|which|can you|could you|will you|would you|do you|did you|are you|is there|tell me|explain|laugh|sing|meow|kya|kyu|kyun|kaise|kahan|kaun|batao|suno)\b/i;

const DURABLE_DECLARATION_PATTERNS = [
  /\b(?:my|our)\s+(?:new\s+|main\s+|current\s+)?(?:project|app|website|startup|saas|agent|company|channel|stack|goal|aim|target|dream|birthday|exam|interview)\s+(?:is|name|called|focuses|uses|will)\b/i,
  /\b(?:i am|i'm|we are|we're)\s+(?:building|creating|developing|launching|working on|preparing for|studying for)\b/i,
  /\b(?:i|we)\s+(?:built|launched|completed|finished|shipped|decided to use)\b/i,
  /\b(?:i\s+(?:always|strictly)\s+prefer|my\s+preference\s+is|always\s+use|never\s+use)\b/i,
  /\b(?:maine|humne)\s+[\w\s]{2,25}\s+(?:banaya|shuru kiya|complete kiya)\b/i,
  /\b(?:mera|hamara)\s+(?:project|app|goal|target|interview)\b/i,
];

export class MemoryExtractionEngine {
  private isProcessing = false;
  private lastAutoSavedAt = 0;
  private readonly AUTO_SAVE_COOLDOWN_MS = 60 * 1000;
  private readonly MAX_AUTO_MEMORIES_CAP = 80;

  /**
   * Strict rule-based pre-filter: ONLY truly durable projects, milestones, core preferences,
   * or explicit "remember this" commands pass into extraction.
   */
  public isWorthAnalyzing(text: string): boolean {
    if (!text || text.trim().length < 12) return false;
    const clean = text.trim();

    // Explicit save request is ALWAYS worth analyzing
    if (EXPLICIT_SAVE_PATTERNS.some((p) => p.test(clean))) {
      return true;
    }

    // Skip casual greetings, temporary pleasantries, or illness
    if (LOW_VALUE_PATTERNS.some((p) => p.test(clean))) {
      return false;
    }

    // Skip questions, commands, and casual conversational prompts
    if (clean.endsWith("?") || QUESTION_OR_CHAT_START.test(clean)) {
      return false;
    }

    // Require clear first-person durable declaration (no generic catch-all length threshold)
    return DURABLE_DECLARATION_PATTERNS.some((pattern) => pattern.test(clean));
  }

  private hasHighOverlap(a: string, b: string): boolean {
    const normalize = (s: string) =>
      new Set(
        s
          .toLowerCase()
          .replace(/[^a-z0-9\u0900-\u097F\s]/g, " ")
          .split(/\s+/)
          .filter((w) => w.length > 2)
      );
    const setA = normalize(a);
    const setB = normalize(b);
    if (setA.size === 0 || setB.size === 0) return false;
    let shared = 0;
    for (const token of setA) {
      if (setB.has(token)) shared++;
    }
    const union = setA.size + setB.size - shared;
    return union > 0 && shared / union >= 0.55;
  }

  /**
   * Extracts ONLY genuinely important, durable memories from a conversation turn.
   */
  public async analyzeTurn(
    userMessage: string,
    assistantReply?: string,
    conversationId?: string
  ): Promise<NexaMemory | null> {
    if (this.isProcessing) return null;

    const settings = await nexaMemoryStorage.getSettings();
    const isExplicit = EXPLICIT_SAVE_PATTERNS.some((p) => p.test(userMessage));

    // If automatic memory is disabled and it's NOT an explicit save request, skip
    if (!settings.autoMemoryEnabled && !isExplicit) {
      return null;
    }

    if (!isExplicit) {
      if (Date.now() - this.lastAutoSavedAt < this.AUTO_SAVE_COOLDOWN_MS) {
        return null;
      }
      if (!this.isWorthAnalyzing(userMessage)) {
        return null;
      }
    }

    this.isProcessing = true;

    try {
      const client = getGeminiClient();
      if (!client) {
        if (isExplicit) {
          return await this.saveDirectExplicitMemory(userMessage);
        }
        return null;
      }

      const existingMemories = await nexaMemoryStorage.getAll();
      const autoCount = existingMemories.filter((m) => m.source === "Automatic").length;
      const existingSummary = existingMemories
        .slice(0, 30)
        .map((m) => `[ID: ${m.id}] [${m.category}] ${m.title}: ${m.content.slice(0, 80)} (${m.status})`)
        .join("\n");

      const systemPrompt = `You are NEXA's Strict Long-Term Memory Gatekeeper.
Your DEFAULT action is "SKIP". Almost all messages do NOT belong in permanent storage.
ONLY save or update a memory if the turn contains an EXTREMELY IMPORTANT, durable long-term fact that Bhavik will still need months from now:
1. Active or completed projects, apps, startups, launches, and major technical milestones.
2. Core identity, education, interview/career targets, or permanent workflow/tech-stack preferences.
3. Explicit user requests ("remember this", "save this in memory").

STRICTLY SKIP (return "action": "SKIP"):
- Normal conversations, banter, flirting, emotional venting, jokes, greetings, or temporary feelings.
- Questions, commands ("open YouTube", "draft an email", "tell me"), or transient tasks.
- Anything vague, trivial, or already covered by EXISTING MEMORIES below (if updating an existing project, use "UPDATE" with existingMemoryId instead of creating a duplicate!).
- NEVER invent facts or save speculation.

EXISTING MEMORIES:
${existingSummary || "(No prior memories stored)"}`;

      const userPrompt = `USER MESSAGE: "${userMessage}"
ASSISTANT REPLY: "${assistantReply || ""}"

Extract memory decision:
{
  "action": "SAVE | UPDATE | SKIP | ASK",
  "title": "string (concise descriptive title)",
  "content": "string (factual, objective summary)",
  "category": "Identity | Preferences | Life | Active | Relationships | Milestones | Behaviors",
  "tags": ["tag1", "tag2"],
  "status": "Active | Planned | Completed | Archived",
  "existingMemoryId": "id string or null",
  "reason": "brief explanation",
  "confidence": 0.0 to 1.0
}`;

      const response = await client.models.generateContent({
        model: GEMINI_MODELS.TEXT_FAST,
        contents: [
          { role: "user", parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }] }
        ],
        config: {
          responseMimeType: "application/json",
          maxOutputTokens: 450,
        },
      });

      const responseText = response.text?.trim() || "";
      if (!responseText) return null;

      let result: MemoryExtractionResult;
      try {
        result = JSON.parse(responseText);
      } catch (err) {
        console.warn("[MemoryExtractionEngine] JSON parse error:", err);
        return null;
      }

      if (result.action === "SKIP" || result.action === "ASK") {
        return null;
      }

      // Require high confidence for non-explicit background saves so casual chatter never pollutes storage
      const confidence = typeof result.confidence === "number" ? result.confidence : 0.7;
      if (!isExplicit && confidence < 0.85) {
        return null;
      }

      // Handle UPDATE action
      if (result.action === "UPDATE" && result.existingMemoryId) {
        const existing = await nexaMemoryStorage.getById(result.existingMemoryId);
        if (existing) {
          const updated = await nexaMemoryStorage.update(existing.id, {
            content: result.content || existing.content,
            title: result.title || existing.title,
            status: result.status || existing.status,
            tags: Array.from(new Set([...(existing.tags || []), ...(result.tags || [])])),
            verificationStatus: isExplicit ? "UserVerified" : existing.verificationStatus,
          });
          if (!isExplicit) this.lastAutoSavedAt = Date.now();

          if (settings.notifyOnAutoSave && typeof window !== "undefined") {
            window.dispatchEvent(
              new CustomEvent("nexa-memory-toast", {
                detail: {
                  type: "update",
                  title: updated.title,
                  category: updated.category,
                },
              })
            );
          }
          return updated;
        }
      }

      // Handle SAVE action
      if (result.action === "SAVE" && result.title && result.content && result.category) {
        // Prevent automatic vault bloat past soft cap
        if (!isExplicit && autoCount >= this.MAX_AUTO_MEMORIES_CAP) {
          return null;
        }

        // Strict local duplicate + fuzzy token overlap check
        const candidateText = `${result.title} ${result.content}`;
        const isDuplicate = existingMemories.some(
          (m) =>
            m.title.toLowerCase() === result.title!.toLowerCase() ||
            m.content.toLowerCase().includes(result.content!.toLowerCase()) ||
            this.hasHighOverlap(`${m.title} ${m.content}`, candidateText)
        );
        if (isDuplicate) return null;

        const newMemory: NexaMemory = {
          id: `mem-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
          userId: "bhavik-core",
          title: result.title.trim(),
          content: result.content.trim(),
          category: result.category as MemoryCategory,
          tags: result.tags || [],
          source: isExplicit ? "Manual" : "Automatic",
          status: (result.status as MemoryStatus) || "Active",
          verificationStatus: isExplicit ? "UserVerified" : "AIExtracted",
          confidence,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          lastRecalledAt: null,
          recallCount: 0,
          relatedMemoryIds: [],
          sourceConversationId: conversationId || null,
        };

        const saved = await nexaMemoryStorage.save(newMemory);
        if (!isExplicit) this.lastAutoSavedAt = Date.now();

        if (settings.notifyOnAutoSave && typeof window !== "undefined") {
          window.dispatchEvent(
            new CustomEvent("nexa-memory-toast", {
              detail: {
                type: "save",
                title: saved.title,
                category: saved.category,
              },
            })
          );
        }

        return saved;
      }
    } catch (err) {
      console.warn("[MemoryExtractionEngine] Skipping background turn analysis:", err);
      if (isExplicit) {
        try {
          return await this.saveDirectExplicitMemory(userMessage);
        } catch {
          return null;
        }
      }
    } finally {
      this.isProcessing = false;
    }

    return null;
  }

  /**
   * Direct fallback for explicit user commands ("remember that...") when model is offline
   */
  private async saveDirectExplicitMemory(rawText: string): Promise<NexaMemory> {
    const cleaned = rawText
      .replace(EXPLICIT_SAVE_PATTERNS[0], "")
      .replace(/^remember[:\s]*/i, "")
      .replace(/^save to memory[:\s]*/i, "")
      .trim();

    const title = cleaned.length > 40 ? cleaned.slice(0, 40) + "..." : cleaned;

    const memory: NexaMemory = {
      id: `mem-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      userId: "bhavik-core",
      title: title || "User Standing Memory",
      content: cleaned,
      category: "Preferences",
      tags: ["explicit-save"],
      source: "Manual",
      status: "Active",
      verificationStatus: "UserVerified",
      confidence: 1.0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      lastRecalledAt: null,
      recallCount: 0,
      relatedMemoryIds: [],
      sourceConversationId: null,
    };

    return nexaMemoryStorage.save(memory);
  }
}

export const memoryExtractionEngine = new MemoryExtractionEngine();
