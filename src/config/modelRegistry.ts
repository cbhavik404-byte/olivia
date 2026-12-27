export const GEMINI_MODELS = {
  TEXT_PRIMARY: 'gemini-4-hydrogen',
  TEXT_FAST: 'gemini-3.5-flash-lite',
  TEXT_FALLBACK: 'gemini-3.5-flash-lite',
  EMBEDDING: 'gemini-embedding-2',
  TTS_PRIMARY: 'gemini-3.8-flash-tts',
  TTS_FAST: 'gemini-3.8-flash-lite-tts',
  IMAGE_PRIMARY: 'gemini-3.1-flash-lite-image',
  IMAGE_FALLBACK: 'gemini-nano-banana-3',
  LIVE_AUDIO: 'gemini-4-live',
} as const;

export type GeminiTaskType = 'search' | 'textReasoning' | 'textFast' | 'tts' | 'image' | 'live';

export const GEMINI_MODEL_CHAINS: Record<GeminiTaskType, readonly string[]> = {
  search: [GEMINI_MODELS.TEXT_FAST, GEMINI_MODELS.TEXT_PRIMARY],
  textReasoning: [GEMINI_MODELS.TEXT_PRIMARY, GEMINI_MODELS.TEXT_FAST],
  textFast: [GEMINI_MODELS.TEXT_FAST, GEMINI_MODELS.TEXT_PRIMARY],
  tts: [GEMINI_MODELS.TTS_FAST, GEMINI_MODELS.TTS_PRIMARY],
  image: [GEMINI_MODELS.IMAGE_PRIMARY, GEMINI_MODELS.IMAGE_FALLBACK],
  live: [GEMINI_MODELS.LIVE_AUDIO],
};

export function resolveModelChain(override?: string, task: GeminiTaskType = 'textReasoning'): string[] {
  const base = [...(GEMINI_MODEL_CHAINS[task] || GEMINI_MODEL_CHAINS.textReasoning)];
  if (!override || !override.trim()) {
    return base;
  }
  const clean = override.trim();
  return [clean, ...base.filter((m) => m !== clean)];
}
