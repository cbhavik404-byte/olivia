import { GoogleGenAI, Type } from '@google/genai';
import { GEMINI_MODELS, resolveModelChain } from './src/config/modelRegistry.ts';
import {
  computeLocalSemanticVector,
  createBriefingDb,
  getResearchLoopByIdDb,
  listDueResearchLoopsDb,
  listMemories,
  listMemoriesMissingGeminiEmbeddingDb,
  listRecentResearchFindingsDb,
  recordResearchLoopFindingDb,
  updateMemoryEmbeddingDb,
  updateResearchLoopDb,
  upsertMemory,
} from './serverDb.ts';

type GetGeminiClientFn = (apiVersion?: string) => GoogleGenAI;

const embeddingCache = new Map<string, { vector: number[]; modelUsed: string }>();
const MAX_EMBEDDING_CACHE = 250;
let embeddingCooldownUntil = 0;

function isRateLimitError(err: any): boolean {
  const status = err?.status || err?.code || err?.error?.code || err?.error?.status;
  if (status === 429 || status === 'RESOURCE_EXHAUSTED') return true;
  const msg = String(err?.message || err?.error?.message || err || '').toLowerCase();
  return msg.includes('429') || msg.includes('quota') || msg.includes('resource_exhausted') || msg.includes('rate');
}

function parseRetryDelayMs(err: any): number {
  const msg = String(err?.message || err || '');
  const match = msg.match(/retry in\s+(\d+(?:\.\d+)?)s/i) || msg.match(/"retryDelay"\s*:\s*"(\d+)s"/i);
  if (match && match[1]) {
    const secs = Math.ceil(parseFloat(match[1]));
    if (!Number.isNaN(secs) && secs > 0) return Math.min(300_000, Math.max(15_000, secs * 1000));
  }
  return 65_000;
}

function cacheEmbedding(key: string, value: { vector: number[]; modelUsed: string }) {
  if (embeddingCache.size >= MAX_EMBEDDING_CACHE) {
    const oldestKey = embeddingCache.keys().next().value;
    if (oldestKey !== undefined) embeddingCache.delete(oldestKey);
  }
  embeddingCache.set(key, value);
}

export async function embedTextWithGemini(
  text: string,
  getClient: GetGeminiClientFn
): Promise<{ vector: number[]; modelUsed: string }> {
  const clean = String(text || '').trim().slice(0, 6000);
  if (!clean) {
    return { vector: computeLocalSemanticVector(''), modelUsed: 'local-semantic-v1' };
  }

  const cached = embeddingCache.get(clean);
  if (cached) return cached;

  const hasKey = Boolean((process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY || '').trim());
  if (!hasKey || Date.now() < embeddingCooldownUntil) {
    return { vector: computeLocalSemanticVector(clean), modelUsed: 'local-semantic-v1' };
  }

  try {
    const ai = getClient('v1beta');
    const result = await ai.models.embedContent({
      model: GEMINI_MODELS.EMBEDDING,
      contents: [clean],
    });
    const values = result.embeddings?.[0]?.values;
    if (Array.isArray(values) && values.length > 0) {
      const entry = { vector: values, modelUsed: GEMINI_MODELS.EMBEDDING };
      cacheEmbedding(clean, entry);
      return entry;
    }
  } catch (err: any) {
    if (isRateLimitError(err)) {
      const wasCoolingDown = Date.now() < embeddingCooldownUntil;
      embeddingCooldownUntil = Date.now() + parseRetryDelayMs(err);
      if (!wasCoolingDown) {
        console.info(`[SemanticVector] Gemini embedding rate limit hit; using local semantic fallback for ${Math.round((embeddingCooldownUntil - Date.now()) / 1000)}s.`);
      }
    } else {
      console.info('[SemanticVector] Using local semantic vector fallback:', String(err?.message || err).slice(0, 140));
    }
  }

  return { vector: computeLocalSemanticVector(clean), modelUsed: 'local-semantic-v1' };
}

export async function reindexPendingMemoryEmbeddings(
  getClient: GetGeminiClientFn,
  limit: number = 25
): Promise<{ processed: number; geminiCount: number; localCount: number }> {
  const pending = listMemoriesMissingGeminiEmbeddingDb(limit);
  if (pending.length === 0) {
    return { processed: 0, geminiCount: 0, localCount: 0 };
  }

  const hasKey = Boolean((process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY || '').trim());
  if (!hasKey || Date.now() < embeddingCooldownUntil) {
    return { processed: 0, geminiCount: 0, localCount: pending.length };
  }

  let geminiCount = 0;
  let localCount = 0;
  const batchSize = 20;

  for (let i = 0; i < pending.length; i += batchSize) {
    if (Date.now() < embeddingCooldownUntil) {
      localCount += pending.length - i;
      break;
    }
    const chunk = pending.slice(i, i + batchSize);
    const texts = chunk.map((mem: any) =>
      `${mem.title || ''}\n${mem.category || ''}\n${mem.projectName || ''}\n${mem.content || ''}\n${(mem.tags || []).join(', ')}`.trim().slice(0, 6000)
    );
    try {
      const ai = getClient('v1beta');
      const result = await ai.models.embedContent({
        model: GEMINI_MODELS.EMBEDDING,
        contents: texts,
      });
      const embeddings = result.embeddings || [];
      for (let j = 0; j < chunk.length; j++) {
        const mem = chunk[j];
        const values = embeddings[j]?.values;
        if (Array.isArray(values) && values.length > 0) {
          cacheEmbedding(texts[j], { vector: values, modelUsed: GEMINI_MODELS.EMBEDDING });
          updateMemoryEmbeddingDb(mem.id, values, GEMINI_MODELS.EMBEDDING);
          geminiCount++;
        } else {
          localCount++;
        }
      }
    } catch (err: any) {
      if (isRateLimitError(err)) {
        embeddingCooldownUntil = Date.now() + parseRetryDelayMs(err);
      }
      localCount += pending.length - i;
      break;
    }
  }

  return {
    processed: geminiCount + localCount,
    geminiCount,
    localCount,
  };
}

function extractGroundingSources(response: any): { title: string; url: string }[] {
  const chunks = response?.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks)) return [];
  const seen = new Set<string>();
  const sources: { title: string; url: string }[] = [];
  for (const ch of chunks) {
    const uri = ch?.web?.uri;
    const title = ch?.web?.title || uri;
    if (uri && typeof uri === 'string' && !seen.has(uri)) {
      seen.add(uri);
      sources.push({ title: String(title || uri).slice(0, 140), url: uri });
    }
  }
  return sources.slice(0, 6);
}

function safeParseJsonObject(raw: string): any | null {
  try {
    const trimmed = String(raw || '').trim();
    const cleaned = trimmed.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    return JSON.parse(cleaned);
  } catch {
    const match = String(raw || '').match(/\{[\s\S]*\}/);
    if (match) {
      try {
        return JSON.parse(match[0]);
      } catch {}
    }
    return null;
  }
}

export async function executeResearchLoopById(
  loopId: string,
  getClient: GetGeminiClientFn
) {
  const loop = getResearchLoopByIdDb(loopId);
  if (!loop) {
    throw new Error('Research loop not found');
  }

  updateResearchLoopDb(loopId, { status: 'running', lastError: null });

  const priorFindings = Array.isArray(loop.findings) ? loop.findings.slice(0, 3) : [];
  const priorContext = priorFindings.length > 0
    ? `Previous findings (avoid repeating, build deeper):\n${priorFindings.map((f: any) => `- ${f.headline}: ${f.synthesis}`).join('\n')}`
    : 'No prior findings yet — perform fresh foundational + current-state research.';

  const projectMemories = listMemories({ tier: 'project' }).slice(0, 6);
  const memoryContext = projectMemories.length > 0
    ? `User Active Project Context:\n${projectMemories.map((m: any) => `- ${m.title}: ${String(m.content).slice(0, 220)}`).join('\n')}`
    : '';

  const prompt = [
    `You are NEXA's Autonomous Cognitive Architect & Background Research Loop Engine.`,
    `Research Topic: "${loop.topic}"`,
    loop.objective ? `Specific Engineering / Strategic Objective: "${loop.objective}"` : '',
    memoryContext,
    priorContext,
    `Perform focused, current research using Google Search grounding when online and synthesize:`,
    `1. A sharp executive headline`,
    `2. A concise, technically accurate 2-4 sentence synthesis`,
    `3. 3 concrete software architecture or execution takeaways tailored to the user's projects.`,
    `Return ONLY JSON with keys: "headline" (string), "synthesis" (string), "architectureTakeaways" (array of 3 concise strings).`,
  ].filter(Boolean).join('\n\n');

  const models = resolveModelChain(undefined, 'search');
  let rawText = '';
  let sources: { title: string; url: string }[] = [];
  let lastErr: any = null;

  const hasKey = Boolean((process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY || '').trim());
  if (!hasKey) {
    updateResearchLoopDb(loopId, {
      status: 'error',
      lastError: 'GEMINI_API_KEY is not configured on the server.',
    });
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  for (const model of models) {
    try {
      const ai = getClient('v1beta');
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });
      rawText = String(response.text || '').trim();
      sources = extractGroundingSources(response);
      if (rawText) break;
    } catch (err: any) {
      lastErr = err;
    }
  }

  if (!rawText) {
    const errMsg = lastErr?.message || 'Research model returned an empty response.';
    updateResearchLoopDb(loopId, {
      status: 'error',
      lastError: errMsg,
      nextRunAt: new Date(Date.now() + Math.max(15, loop.intervalMinutes) * 60000).toISOString(),
    });
    throw new Error(errMsg);
  }

  const parsed = safeParseJsonObject(rawText);
  const headline = String(parsed?.headline || `${loop.topic} — Research Update`).trim();
  const synthesis = String(parsed?.synthesis || rawText.slice(0, 700)).trim();
  const takeaways: string[] = Array.isArray(parsed?.architectureTakeaways)
    ? parsed.architectureTakeaways.map((t: any) => String(t).trim()).filter(Boolean).slice(0, 5)
    : [];

  let savedMemoryId: string | null = null;
  if (loop.autoArchiveToMemory) {
    const memId = `mem-research-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const memContent = `${synthesis}${takeaways.length > 0 ? `\n\nKey Takeaways:\n- ${takeaways.join('\n- ')}` : ''}`;
    const { vector, modelUsed } = await embedTextWithGemini(`${headline}\n${memContent}`, getClient);
    upsertMemory({
      id: memId,
      userId: 'bhavik-core',
      title: `Research: ${headline.slice(0, 140)}`,
      content: memContent,
      category: 'Active',
      tags: ['autonomous-research', ...loop.topic.toLowerCase().split(/\s+/).slice(0, 3)],
      source: 'Automatic',
      status: 'Active',
      verificationStatus: 'AIExtracted',
      confidence: 0.9,
      tier: 'long_term',
      personalityId: 'shared',
      embedding: vector,
      embeddingModel: modelUsed,
    });
    savedMemoryId = memId;
  }

  const finding = recordResearchLoopFindingDb({
    loopId,
    headline,
    synthesis,
    architectureTakeaways: takeaways,
    sources,
    savedMemoryId,
    intervalMinutes: loop.intervalMinutes,
  });

  return {
    loop: getResearchLoopByIdDb(loopId),
    finding,
  };
}

export async function generateCognitiveBriefing(params: {
  windowType: 'morning' | 'evening' | 'on_demand';
  habitSummary?: string;
  gmailSummary?: string;
  getClient: GetGeminiClientFn;
}) {
  const { windowType, habitSummary = '', gmailSummary = '', getClient } = params;
  const today = new Date().toISOString().slice(0, 10);

  const allMemories = listMemories().slice(0, 18);
  const activeProjects = allMemories.filter((m: any) => m.category === 'Active' || m.tier === 'project').slice(0, 6);
  const unresolvedTemp = allMemories.filter((m: any) => m.tier === 'temporary' && m.resolutionStatus !== 'resolved').slice(0, 5);
  const recentFindings = listRecentResearchFindingsDb(5);

  const hasKey = Boolean((process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY || '').trim());
  const windowLabel =
    windowType === 'morning' ? 'Morning Architectural Briefing'
      : windowType === 'evening' ? 'Evening Cognitive Review & Wrap-Up'
      : 'On-Demand Executive Briefing';

  if (!hasKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  const prompt = [
    `You are NEXA, an advanced cognitive copilot and software architect preparing a proactive ${windowLabel} for Bhavik on ${today}.`,
    `Active Project Memories:\n${activeProjects.map((m: any) => `- ${m.title}: ${String(m.content).slice(0, 220)}`).join('\n') || 'None logged yet.'}`,
    `Unresolved Open Issues:\n${unresolvedTemp.map((m: any) => `- ${m.title}: ${String(m.content).slice(0, 180)}`).join('\n') || 'None.'}`,
    `Recent Autonomous Research Loop Findings:\n${recentFindings.map((f: any) => `- [${f.loopTopic || 'Research'}] ${f.headline}: ${String(f.synthesis).slice(0, 220)}`).join('\n') || 'None yet.'}`,
    habitSummary ? `Daily Habits Context:\n${habitSummary}` : '',
    gmailSummary ? `Inbox Context:\n${gmailSummary}` : '',
    windowType === 'morning'
      ? `Focus on clarity for today: top engineering/product priorities, risk blockers, and high-leverage first moves.`
      : `Focus on synthesis: what progressed, what open threads remain unresolved, research insights archived, and tomorrow's first step.`,
    `Be crisp, grounded strictly in the provided data (no invented metrics or fake deadlines).`,
  ].filter(Boolean).join('\n\n');

  const models = resolveModelChain(undefined, 'textReasoning');
  let rawJson = '';
  let modelUsed = models[0];

  for (const model of models) {
    try {
      const ai = getClient('v1beta');
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              executiveSummary: { type: Type.STRING },
              priorities: { type: Type.ARRAY, items: { type: Type.STRING } },
              projectHighlights: { type: Type.ARRAY, items: { type: Type.STRING } },
              researchHighlights: { type: Type.ARRAY, items: { type: Type.STRING } },
              suggestedActions: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
          },
        },
      });
      rawJson = String(response.text || '').trim();
      modelUsed = model;
      if (rawJson) break;
    } catch (err) {
      console.warn(`[CognitiveBriefing] Model ${model} attempt warning:`, err);
    }
  }

  const parsed = safeParseJsonObject(rawJson) || {};
  return createBriefingDb({
    windowType,
    briefingDate: today,
    title: String(parsed.title || `${windowLabel} — ${today}`).slice(0, 160),
    executiveSummary: String(parsed.executiveSummary || 'Briefing compiled from active project memories and autonomous research loops.').trim(),
    priorities: Array.isArray(parsed.priorities) ? parsed.priorities.map(String).slice(0, 5) : [],
    projectHighlights: Array.isArray(parsed.projectHighlights) ? parsed.projectHighlights.map(String).slice(0, 5) : [],
    researchHighlights: Array.isArray(parsed.researchHighlights) ? parsed.researchHighlights.map(String).slice(0, 5) : [],
    suggestedActions: Array.isArray(parsed.suggestedActions) ? parsed.suggestedActions.map(String).slice(0, 5) : [],
    modelUsed,
  });
}

let researchSchedulerTimer: NodeJS.Timeout | null = null;
let schedulerBusy = false;

export function startCognitiveResearchScheduler(getClient: GetGeminiClientFn): void {
  if (researchSchedulerTimer) return;
  researchSchedulerTimer = setInterval(async () => {
    if (schedulerBusy) return;
    schedulerBusy = true;
    try {
      const dueLoops = listDueResearchLoopsDb();
      if (dueLoops.length > 0) {
        const target = dueLoops[0];
        await executeResearchLoopById(target.id, getClient).catch((err) => {
          console.warn('[ResearchLoopScheduler] Execution warning:', err?.message || err);
        });
      }
    } finally {
      schedulerBusy = false;
    }
  }, 60 * 1000);
}

export function stopCognitiveResearchScheduler(): void {
  if (researchSchedulerTimer) {
    clearInterval(researchSchedulerTimer);
    researchSchedulerTimer = null;
  }
}
