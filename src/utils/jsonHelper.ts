/**
 * Resilient JSON extractor for LLM outputs that may include markdown fences
 * or extra commentary around the JSON object or array.
 */
export function extractJsonFromText<T = any>(raw: string, fallback: T): T {
  const text = String(raw || '').trim();
  if (!text) return fallback;

  // Strip ```json ... ``` or ``` ... ``` fences
  const withoutFences = text
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  // Direct parse attempt
  for (const candidate of [text, withoutFences]) {
    try {
      return JSON.parse(candidate) as T;
    } catch {}
  }

  // Locate first valid JSON object or array span
  const firstObj = withoutFences.indexOf('{');
  const firstArr = withoutFences.indexOf('[');
  let start = -1;
  if (firstObj !== -1 && firstArr !== -1) {
    start = Math.min(firstObj, firstArr);
  } else {
    start = firstObj !== -1 ? firstObj : firstArr;
  }

  if (start !== -1) {
    const openChar = withoutFences[start];
    const closeChar = openChar === '{' ? '}' : ']';
    const lastClose = withoutFences.lastIndexOf(closeChar);
    if (lastClose > start) {
      const sliced = withoutFences.slice(start, lastClose + 1);
      try {
        return JSON.parse(sliced) as T;
      } catch {}
    }
  }

  return fallback;
}
