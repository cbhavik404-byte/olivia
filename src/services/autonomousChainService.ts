export interface PipelineStep {
  id: string;
  label: string;
  status: "pending" | "running" | "completed" | "error";
  detail?: string;
}

export interface AutonomousToolHandlers {
  searchWeb: (query: string) => Promise<string>;
  openStudyBoard?: () => void;
  openCreationStudio?: (tab: "ppt" | "thumbnail" | "website" | "document" | "proposal") => void;
  writeToNotepad?: (text: string, openPanel?: boolean) => void;
  openUrl?: (url: string) => void;
}

export function isCompoundOrAutonomousIntent(text: string): boolean {
  const lower = (text || "").toLowerCase().trim();
  if (!lower) return false;
  const hasMultipleSteps =
    (/\band\s+(?:write|save|open|put|create|send)\b/i.test(lower) &&
      /\b(?:research|search|find|analyze|compare|build)\b/i.test(lower)) ||
    /\b(?:autonomous|deep\s+research|step\s+by\s+step\s+pipeline)\b/i.test(lower);
  return hasMultipleSteps && !lower.includes("chatgpt") && !lower.includes("claude") && !lower.includes("youtube");
}

export async function runAutonomousToolChain(
  userPrompt: string,
  handlers: AutonomousToolHandlers,
  onProgress: (steps: PipelineStep[]) => void
): Promise<{ finalSpeech: string; steps: PipelineStep[] }> {
  const steps: PipelineStep[] = [
    { id: "step-research", label: "Research & verify facts online", status: "running" },
    { id: "step-synthesize", label: "Synthesize notes & organize actions", status: "pending" },
  ];
  onProgress([...steps]);

  let researchOutput = "";
  try {
    researchOutput = await handlers.searchWeb(userPrompt);
    steps[0] = { ...steps[0], status: "completed", detail: researchOutput.slice(0, 120) };
  } catch (err: any) {
    steps[0] = { ...steps[0], status: "error", detail: err?.message || "Search error" };
  }
  steps[1] = { ...steps[1], status: "running" };
  onProgress([...steps]);

  const lower = userPrompt.toLowerCase();
  if (lower.includes("notepad") || lower.includes("save") || lower.includes("write")) {
    handlers.writeToNotepad?.(`# Research Brief: ${userPrompt}\n\n${researchOutput}`, true);
  }
  if (lower.includes("ppt") || lower.includes("presentation") || lower.includes("deck")) {
    handlers.openCreationStudio?.("ppt");
  } else if (lower.includes("website") || lower.includes("landing page")) {
    handlers.openCreationStudio?.("website");
  }

  steps[1] = { ...steps[1], status: "completed", detail: "Completed deliverables" };
  onProgress([...steps]);

  const finalSpeech = researchOutput
    ? `Done, Bhavik! Here is the concise summary: ${researchOutput.slice(0, 320)}`
    : "Completed the autonomous task chain for you, Bhavik.";

  return { finalSpeech, steps };
}
