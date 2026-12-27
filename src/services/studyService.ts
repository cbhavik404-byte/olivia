import { StudyBoxState, StudyDifficulty, StudyQuestion } from "../types";
import { getGeminiClient } from "./aiClient";
import { GEMINI_MODELS } from "../config/modelRegistry";
import { extractJsonFromText } from "../utils/jsonHelper";

const STUDY_STORAGE_KEY = "nexa_visual_study_box_v1";

const DEFAULT_STUDY_BOX: StudyBoxState = {
  subject: "General Studies & STEM",
  sourceTitle: "Welcome to Aoi Sensei's Board",
  difficultyLevel: "medium",
  totalQuestions: 1,
  currentQuestionIndex: 0,
  questions: [
    {
      questionNumber: 1,
      question: "Upload any exam paper, PDF, photo, or search any syllabus topic above to begin!",
      visualIllustration: "  [ Upload PDF / Image ]  --->  [ Aoi Sensei Extracts Qs ]  --->  [ Visual Blackboard Mastery ]",
      explanation: "Konnichiwa, Bhavik-kun! Once you upload a paper or search a topic, I will break every single question down step-by-step on this blackboard.",
      keyFormulaOrConcept: "Active Visual Recall + Stepwise Understanding",
      commonMistakes: "Memorizing formulas without visualizing how variables interact.",
      difficulty: "medium",
    },
  ],
  blackboardNotes: "Upload a question paper or enter any topic to populate the visual blackboard.",
  studyChat: [],
};

export function getSavedStudyBox(): StudyBoxState {
  if (typeof window === "undefined") return { ...DEFAULT_STUDY_BOX };
  try {
    const raw = localStorage.getItem(STUDY_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_STUDY_BOX };
    return { ...DEFAULT_STUDY_BOX, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_STUDY_BOX };
  }
}

export function saveStudyBox(box: StudyBoxState): void {
  if (typeof window === "undefined") return;
  try {
    const next = { ...box, lastUpdated: new Date().toISOString() };
    localStorage.setItem(STUDY_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent("nexa-study-box-updated", { detail: next }));
  } catch {}
}

export async function analyzeStudyMaterial(input: {
  name: string;
  mimeType?: string;
  base64?: string;
  text?: string;
  level: StudyDifficulty;
}): Promise<StudyBoxState> {
  const ai = getGeminiClient();
  const parts: any[] = [];
  if (input.base64 && input.mimeType) {
    parts.push({ inlineData: { mimeType: input.mimeType, data: input.base64 } });
  }
  parts.push({
    text: `You are Aoi Sensei, an expert STEM and exam teacher. Analyze this study material ("${input.name}") at "${input.level}" difficulty.${input.text ? `\n\nContent:\n${input.text.slice(0, 14000)}` : ""}

Return ONLY valid JSON:
{
  "subject": "string",
  "sourceTitle": "string",
  "blackboardNotes": "string",
  "questions": [
    {
      "questionNumber": 1,
      "question": "string",
      "visualIllustration": "ASCII diagram or step flow",
      "explanation": "Clear step-by-step explanation",
      "answer": "Final answer",
      "keyFormulaOrConcept": "Key formula or rule",
      "commonMistakes": "Pitfall to avoid"
    }
  ]
}`,
  });

  const res = await ai.models.generateContent({
    model: GEMINI_MODELS.TEXT_PRIMARY,
    contents: [{ role: "user", parts }],
    config: { responseMimeType: "application/json" },
  });

  const parsed = extractJsonFromText<any>(res.text, {});
  const questions: StudyQuestion[] = Array.isArray(parsed.questions) && parsed.questions.length > 0
    ? parsed.questions
    : DEFAULT_STUDY_BOX.questions;

  const box: StudyBoxState = {
    subject: parsed.subject || input.name,
    sourceTitle: parsed.sourceTitle || input.name,
    difficultyLevel: input.level,
    totalQuestions: questions.length,
    currentQuestionIndex: 0,
    questions,
    blackboardNotes: parsed.blackboardNotes || `Analyzed ${input.name}`,
    studyChat: [],
  };
  saveStudyBox(box);
  return box;
}

export async function searchAndFetchStudyMaterialOnline(
  query: string,
  difficulty: StudyDifficulty
): Promise<StudyBoxState> {
  const ai = getGeminiClient();

  // Step 1: Grounded Google Search without responseMimeType to avoid API tool+JSON conflict
  let researchSummary = "";
  try {
    const searchRes = await ai.models.generateContent({
      model: GEMINI_MODELS.TEXT_FAST,
      contents: `Find authentic exam syllabus questions, past-paper concepts, key formulas, and common pitfalls for topic: "${query}" at "${difficulty}" level. Provide 5 rich questions with answers and step-by-step details.`,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });
    researchSummary = String(searchRes.text || "").trim();
  } catch {
    researchSummary = "";
  }

  // Step 2: Format grounded research (or direct topic knowledge) into strict JSON
  const res = await ai.models.generateContent({
    model: GEMINI_MODELS.TEXT_PRIMARY,
    contents: `Create an authentic practice exam & study board for topic "${query}" at "${difficulty}" difficulty.${
      researchSummary ? `\n\nGrounded Research Notes:\n${researchSummary.slice(0, 12000)}` : ""
    }

Return ONLY valid JSON:
{
  "subject": "string",
  "sourceTitle": "string",
  "blackboardNotes": "string",
  "questions": [
    {
      "questionNumber": 1,
      "question": "string",
      "visualIllustration": "ASCII diagram showing concept",
      "explanation": "Step-by-step breakdown",
      "answer": "Concise final answer",
      "keyFormulaOrConcept": "Core rule",
      "commonMistakes": "Typical exam trap"
    }
  ]
}`,
    config: {
      responseMimeType: "application/json",
    },
  });

  const parsed = extractJsonFromText<any>(res.text, {});
  if (!Array.isArray(parsed.questions) || parsed.questions.length === 0) {
    throw new Error("Could not structure study questions from the response. Please retry.");
  }
  const questions: StudyQuestion[] = parsed.questions;

  const box: StudyBoxState = {
    subject: parsed.subject || query,
    sourceTitle: parsed.sourceTitle || `${query} (${difficulty.toUpperCase()})`,
    difficultyLevel: difficulty,
    totalQuestions: questions.length,
    currentQuestionIndex: 0,
    questions,
    blackboardNotes: parsed.blackboardNotes || `Topic summary for ${query}`,
    studyChat: [],
  };
  saveStudyBox(box);
  return box;
}

export async function explainVisuallyWithSensei(
  question: StudyQuestion,
  confusionNote: string
): Promise<{
  visualIllustration: string;
  newExplanation: string;
  blackboardUpdate: string;
  voiceScript: string;
}> {
  const ai = getGeminiClient();
  const res = await ai.models.generateContent({
    model: GEMINI_MODELS.TEXT_PRIMARY,
    contents: `You are Aoi Sensei. Student Bhavik-kun is stuck on:
Question: ${question.question}
Doubt: ${confusionNote}

Return ONLY JSON:
{
  "visualIllustration": "Clear ASCII/step diagram",
  "newExplanation": "Crystal-clear explanation resolving the exact confusion",
  "blackboardUpdate": "Short memorable formula/takeaway",
  "voiceScript": "Warm 2-sentence encouraging spoken explanation addressing Bhavik-kun"
}`,
    config: { responseMimeType: "application/json" },
  });

  const parsed = extractJsonFromText<any>(res.text, {});
  return {
    visualIllustration: parsed.visualIllustration || question.visualIllustration || "[Step 1] -> [Step 2] -> [Solved]",
    newExplanation: parsed.newExplanation || question.explanation,
    blackboardUpdate: parsed.blackboardUpdate || question.keyFormulaOrConcept || "Follow each step carefully!",
    voiceScript: parsed.voiceScript || "Hai Bhavik-kun! Check the new diagram on the blackboard—it makes this super clear!",
  };
}
