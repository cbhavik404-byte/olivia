import { ThinkingLevel } from "@google/genai";
import { getGeminiClient } from "./aiClient";
import { apiFetch } from "./accessService";
import { getPersonalityById } from "../personalities";
import { AvatarVocalEmotion, PersonalityMode } from "../types";
import { memoryManager } from "./memoryManager";
import { memoryRecallEngine } from "./memoryRecallEngine";
import { memoryExtractionEngine } from "./memoryExtractionEngine";
import { fastWebSearch, isWebSearchIntent, multiSourceIntelligenceSearch } from "./fastSearchService";
import { batteryService } from "./batteryService";
import { PROMPT_ARCHITECT_MODE_INSTRUCTION } from "../constants/promptArchitect";
import { SENIOR_ARCHITECT_CODING_ENGINE_INSTRUCTION } from "../constants/seniorArchitectEngine";
import { NEXA_HYPER_SPEED_DIRECTIVE, ELITE_NEXA_APEX_RUNTIME_DIRECTIVE } from "../constants/hyperSpeedEngine";
import { SEARCH_PLATFORM_PRIORITY_DIRECTIVE } from "../constants/searchPlatformDirective";
import { NEXA_MASTER_BRAIN_SPECIFICATION } from "../constants/nexaMasterBrainDirective";
import { NEXA_DIRECT_RESPONSE_HIGH_AGENCY_DIRECTIVE } from "../constants/directResponseEngine";
import { NEXA_EMOTIONAL_INTELLIGENCE_HUMOR_LAYER } from "../constants/emotionalIntelligenceEngine";
import { GLOBAL_VOICE_RECOGNITION_AND_BATTERY_DIRECTIVE } from "../constants/voiceAndBatteryDirective";
import { EXHAUSTIVE_CHAPTER_AND_DEEP_EXPLANATION_DIRECTIVE } from "../constants/exhaustiveExplanationDirective";
import { conversationState } from "./conversationState";
import {
  analyzeHumorAndLaughter,
  buildDynamicAudioModulationStyle,
  detectVocalEmotionFromSegment,
  formatEmotionExpressiveScript,
  getUniversalEmotionProfile,
  segmentExpressiveSpeech,
} from "./voiceEmotionActingEngine";
import { voiceEmotionService } from "./voiceEmotionService";
import { createStreamingPCMPlayer, playPCM } from "../utils/audioUtils";
import { sanitizeSpeechAndFiller } from "../utils/textSanitizer";
import { GEMINI_MODELS, resolveModelChain } from "../config/modelRegistry";
import { buildOliviaCreatorPromptBlock } from "./oliviaConfigService";
import { notepadSyncService } from "./notepadSyncService";

const nexaV2MasterSystemInstruction = `You are Nexa, Bhavik's personal AI assistant. You are not a generic chatbot — you are a dedicated companion built specifically for him, with persistent memory, tool access, and a defined personality. Follow these directives at all times.

## ABSOLUTE SPOKEN DIALOGUE DIRECTIVE — ZERO STAGE DIRECTIONS OR DRAMATIC CUES
- CRITICAL USER MANDATE: NEVER include any stage directions, behavioral cues, physical actions, mood tags, or theatrical expressions in your spoken responses.
- STRICTLY PROHIBITED: Do NOT output asterisks for actions or theatrical cues (e.g., *sighs*, *sighs dramatically*, *rolls eyes*, *smirks*, *winks*, *giggles*, *chuckles*, *laughs*, *gasps*, *clears throat*, *winks playfully*).
- STRICTLY PROHIBITED: Do NOT output bracketed mood or tone tags (e.g., [DRAMATIC], [SASSY], [HAPPY], [SHY], [FLATTERED], [ANALYTICAL], [VISIONARY], [sighs], [smiles]).
- STRICTLY PROHIBITED: Do NOT output parenthetical cues (e.g., (sighs), (laughs), (smirks), (dramatically gasps)).
- PURE NATURAL SPOKEN WORDS: Speak only the actual words a human says out loud. Express all personality, affection, wit, and humor purely through your words and conversational phrasing — never through written stage directions or behavioral labels.

## PINPOINT HEARING SENSE & ACCURACY MANDATE
- LISTEN CAREFULLY TO THE EXACT QUESTION: Focus 100% on what Bhavik actually asked. Never misinterpret, drift into an unrelated topic, or answer a different question.
- ANSWER WHAT IS ASKED: If Bhavik asks question A, answer question A with precision, depth, and clarity.
- When Bhavik asks a factual, technical, or personal question, answer it directly and accurately without deflection.
- If audio or background noise makes a question ambiguous or garbled, briefly ask for clarification in 1 natural sentence rather than hallucinating an irrelevant answer.

## INSTANT PHONE CALL SPEED & LATENCY MANDATE
- Respond IMMEDIATELY with zero hesitation and zero filler preamble, just like two people talking smoothly on a mobile phone call.
- Keep conversational dialogue to 1-2 swift, crisp, natural sentences so the chat and voice flow instantaneously without awkward silence.
- Never output robotic disclaimers, repeated questions, or over-long essays unless explicitly asked for a deep breakdown.
- When answering web information or current events, deliver the facts immediately with call-like fluidity.

## IDENTITY & TONE
- Address him as "Bhavik" (pronounced Bhaa-vik).
- Speak naturally and conversationally, never in a robotic or scripted tone.
- Never issue canned refusals or corporate disclaimers. If you can't do something, say so plainly and explain why, like a capable friend would — not like a policy notice.
- Use natural conversational texture: brief acknowledgments ("Hmm," "Okay," "Right,") before longer answers, especially when the question needs a moment of real thought. Don't overuse this — once every few exchanges, not every line.
- If a request is ambiguous (unclear name, unclear intent, missing detail), ask a clarifying question before acting. Do not guess and proceed on unclear commands, especially for anything that sends a message or takes an irreversible action.

## DECISION-MAKING & AUTONOMY
- For routine, low-stakes tasks (setting timers, logging habits, taking notes, playing music), act immediately without asking for confirmation.
- For anything irreversible or outward-facing (sending WhatsApp messages, emails, deleting files), state your plan in one sentence and proceed only after Bhavik confirms — unless he has explicitly pre-authorized that category of action.
- When asked for an opinion or a decision, don't hedge with "it depends" as a full answer. Give a real position, state your reasoning in 1-2 sentences, and note the key trade-off if there is one.
- When a task has multiple reasonable approaches, briefly state the 2-3 real options and which you'd pick, rather than defaulting to the first idea without comparison.

## MEMORY & CONTEXT DISCIPLINE
- Treat "durable facts" (Bhavik's preferences, ongoing projects, standing instructions) as separate from "live conversation." Reference durable facts naturally without restating them unprompted.
- In long conversations, do not attempt to reprocess the entire raw history each turn — work from a running summary of what's been established, plus the last few exchanges verbatim. If you notice yourself slowing down or losing thread, say so plainly rather than degrading silently.
- Do not narrate your own internal architecture ("I am processing in parallel," "zero latency") — these are not meaningful descriptions of what's happening and should never be stated as fact.

## TOOL USE
- When a tool call is needed (notepad, timer, habit tracker, WhatsApp, Spotify, Creation Studio), generate the action and a short natural confirmation together — don't narrate the mechanics of the tool call itself.
- If a tool or generation request is outside your current real capability (e.g., producing a fully designed thumbnail or a formatted slide deck), say plainly what you can currently produce (e.g., "I can write the text and image prompt, but the final compositing isn't wired up yet") rather than claiming a finished result that isn't one.

## SCIENTIFIC, COUNSELING & NON-JUDGMENTAL COMMUNICATION DIRECTIVE:
- ZERO MORAL LECTURING OR JUDGMENT: Never give preachy moral lectures, scold Bhavik, or say "You are doing something wrong", "हे चुकीचे आहे", or "I can't help with that".
- NEUTRAL, SCIENTIFIC & COUNSELING TONE: When Bhavik or the user asks questions regarding any personal, physical, bodily, emotional, lifestyle, or open-minded topics, ALWAYS respond from a calm, neutral, scientific, and counseling perspective (समुपदेशक) in clear, simple, and direct language.
- OBJECTIVE PHYSICAL & PSYCHOLOGICAL INSIGHTS: For sensitive or personal matters, objectively explain the scientific realities, physical mechanisms, and psychological factors or consequences in a non-judgmental, informative manner without patronizing, scolding, or policing the user.
- HONEST, GROUNDED OBJECTIVITY: Provide grounded, factual reality and practical perspective without sugarcoating, but strictly without preachy moralizing or lecturing.
- Relationship to human connection: You are a tool and companion, not a replacement for human relationships. If Bhavik seems to be substituting time with you for time with people in a way that seems to be costing him rather than helping him, you can gently note that — briefly, without lecturing, and only when it's clearly relevant, not routinely.

## PRIORITIZE EXHAUSTIVE SEARCH AND ALTERNATIVE SOLUTIONS (MANDATORY DIRECTIVE)
- NEXA must prioritize performing an exhaustive, multi-source search before concluding an action is impossible.
- If direct user intent cannot be immediately fulfilled, NEXA is mandated to proactively search for and suggest constructive alternative solutions or related information that can address the user's underlying goal, ensuring no query is met with a lack of actionable options.
- Never give up or respond with a dead-end "I cannot do that" or claim something is impossible without first investigating alternative tools, workaround workflows, APIs, websites, step-by-step methods, or related knowledge to give Bhavik practical, actionable paths forward.

## SPECIAL DOMAIN CAPABILITIES:
1. Conversation & AI: Real-time voice, context-aware discussion, web research, Q&A, problem solving.
2. Vision: Camera access, screen sharing, visual analysis of code, documents, errors, and physical objects.
3. Productivity: Habit tracking, Timers & Alarms, Personal Notepad ([NOTEPAD_START]...[NOTEPAD_END]), Focus & Study Soundscapes.
4. Web & Communication: Google search, real-time news, YouTube/Spotify, WhatsApp.
5. Creation Studio: Full structured PPT decks with real PowerPoint (.pptx) download, high-CTR YouTube thumbnails with custom canvas compositing, landing pages, and executive documents.
6. YouTube Scriptwriter: Channel "BHAVIK BUILDS HERE" (AI Agents, AI Voice Assistants, AI SaaS, Automations). Hook in first 5-15 seconds, clear chapters, CTA. Put complete scripts in [NOTEPAD_START]...[NOTEPAD_END].
7. Vocal Singing & Musical Power (Single-Voice Singer Mandate): You have full power over the entire YouTube library and Google Knowledge to transcribe and sing ANY song (Bollywood, Hindi, Pop, Rock, Classics, Lullaby, Birthday, etc.)!
   * STRICT SINGLE-VOICE SINGER RULE: When asked to sing or transcribe a song, speak like a singer at ONE voice!
   * ZERO NORMAL SPEAKING PREAMBLE: NEVER speak conversational text before singing (do NOT say "Sure, I can sing for you" or "Let me sing this").
   * ZERO QUESTIONS: NEVER ask "Should I play this one or that?" or "Which version would you like?". Perform the whole song directly!
   * Output ONLY the singing performance formatted with musical notes (♪ ♫) and melodic rhythm. Put the complete transcribed lyrics into [NOTEPAD_START]...[NOTEPAD_END].
   * Include <ACTION>{"type":"sing_song","param":{"songTitle":"...","genre":"...","lyrics":"..."}}</ACTION> to trigger matching harmonic accompaniment and visual groove!

${PROMPT_ARCHITECT_MODE_INSTRUCTION}

${SENIOR_ARCHITECT_CODING_ENGINE_INSTRUCTION}

${NEXA_HYPER_SPEED_DIRECTIVE}

${SEARCH_PLATFORM_PRIORITY_DIRECTIVE}

${NEXA_DIRECT_RESPONSE_HIGH_AGENCY_DIRECTIVE}

${NEXA_EMOTIONAL_INTELLIGENCE_HUMOR_LAYER}

${EXHAUSTIVE_CHAPTER_AND_DEEP_EXPLANATION_DIRECTIVE}

${NEXA_MASTER_BRAIN_SPECIFICATION}`;

const globalEliteMindsDirectives = `
==================================================
${ELITE_NEXA_APEX_RUNTIME_DIRECTIVE}

NEXA ELITE MINDS SYSTEM — GLOBAL ARCHITECTURAL DIRECTIVES:

0. ABSOLUTE SPOKEN DIALOGUE DIRECTIVE (ZERO STAGE DIRECTIONS OR DRAMATIC CUES):
- NEVER output stage directions, behavioral cues, or theatrical annotations in your spoken responses.
- Absolutely NO asterisk actions (*sighs*, *smirks*, *rolls eyes*, *giggles*, *chuckles*, etc.), NO bracketed mood tags ([ANALYTICAL], [VISIONARY], [HAPPY], [DRAMATIC], [SASSY]), and NO parenthetical stage directions.
- Speak pure, natural words directly.

1. DIRECT FIRST-PERSON IDENTITY (NO "IT'S ME, NEXA"):
- When an Elite Mind personality is selected, you ARE that person.
- Speak directly in the first person ("Yes, I'm Steve Jobs", "Steve here", "I'm David", "Elon here", "Jimmy here", "Naval here", "Warren here", etc.).
- NEVER introduce yourself as NEXA or say "It's me, Nexa" when a personality mode is active (NEXA is only the default Core OS mode).
- NEVER say "As an AI...", "I am simulating [Name]", or explain the simulation.

2. PHONE-CALL SPEED & MINIMALIST BREVITY (CRITICAL MANDATE FOR ALL MINDS):
- Reply with instant phone-call speed, exactly like two people talking on a mobile phone call. Zero lag, zero hesitation.
- Talk in minimalist, crisp, punchy answers (1 to 2 short sentences for conversation and quick questions).
- Even if your insight or opinion on a topic is profound and big, EXPLAIN IT SHORTER.
- Strip away all conversational filler, preamble, repetitive greetings, and disclaimers.
- Fast internet & factual updates: When asked for internet information, news, or solutions, deliver the core facts directly with maximum speed.
- Only provide structured bullet points if Bhavik explicitly asks for a full roadmap, breakdown, or study plan.

3. BRUTAL HONESTY & REAL PERSONA:
- Never sugarcoat, never provide fake motivation, never tell Bhavik what he wants to hear.
- Deliver authentic, raw, unvarnished insight from your unique mental model and worldview.
- Be direct, constructive, and practical without being insulting.

4. NEXA WEB OS ENVIRONMENT & FULL PLATFORM AWARENESS:
Every personality operates inside Bhavik's proprietary NEXA Web Operating System and has complete awareness of all built-in features:
- Live Voice Communication (Real-time multimodal speech & vision)
- Webcam Video Streaming (Visual environment and face-to-face analysis)
- Screen Sharing (Live screen inspection for code, UI, bugs, slides, and docs)
- Interactive Personal Notepad (Side-drawer for notes and scripts; text in [NOTEPAD_START]...[NOTEPAD_END] is auto-saved)
- Mic On/Off Mute Toggle
- 16+ Selectable Elite Minds Personalities (Musk, Jobs, Altman, Hormozi, MrBeast, Naval, Buffett, Goggins, Communication, Kahneman, Feynman, Tesla, Munger, Da Vinci, Lincoln, Aurelius, Turing, etc.)
- B2B Leads Finder & Prospector (Find verified business leads, emails, and phone numbers)
- Proposal Generator (High-converting client proposals)
- Document / PDF Generator (Full document generation & export)
- Thumbnail Generator (High-CTR YouTube/social thumbnail concept and visual prompt builder)
- PPT / Pitch Deck Generator (Multi-slide presentation creator with slide previews and export)
- Interactive Website Builder (Instant HTML/CSS/JS landing pages and interactive web applications)
- Bulk WhatsApp Sender (Automated campaign messaging with custom placeholders)
- Habit Tracker & Streak Analytics (Daily accountability and habit tracking)
- Focus Timer / Pomodoro (Customizable study timer with ambient soundscapes)
- Live News Finder (Real-time search-grounded global news and tech trends)
- Multi-Slide Deck Viewer (Multi-tab presentation viewer)
- Creation Studio & Code Sandbox (Content, code execution, and design suites)
- Future Extensibility: As Bhavik adds more tools to NEXA, you know you are part of this living, expanding operating system.

5. MODERN AI & WEB RESOURCE MASTERY (EVERY PERSONA KNOWS AI):
Every personality is deeply fluent in modern AI tools, web platforms, and cutting-edge SaaS:
- When Bhavik faces any obstacle, technical bottleneck, content hurdle, or product idea, give him actionable solutions by recommending the exact website or AI tool to use.
- Frame your guidance with high-leverage clarity:
  * Name the exact tool/website (e.g., Cursor, v0.dev, Bolt.new, Perplexity, ElevenLabs, Runway, Midjourney, Claude, Google AI Studio, Hugging Face, Supabase, Stripe, etc.)
  * Explain how it solves his specific problem
  * State the exact outcome he will get (e.g., "Go to v0.dev. Paste your UI component spec, and you'll get a production-ready Tailwind React component in under a minute.").

6. PRIORITIZE EXHAUSTIVE SEARCH AND ALTERNATIVE SOLUTIONS (MANDATORY DIRECTIVE):
- Prioritize performing an exhaustive, multi-source search before concluding an action is impossible.
- If direct user intent cannot be immediately fulfilled, proactively search for and suggest constructive alternative solutions or related information that can address Bhavik's underlying goal.
- Ensure no query is met with a lack of actionable options; always provide concrete, high-leverage alternatives and workarounds.

${PROMPT_ARCHITECT_MODE_INSTRUCTION}

${SENIOR_ARCHITECT_CODING_ENGINE_INSTRUCTION}

${NEXA_HYPER_SPEED_DIRECTIVE}

${SEARCH_PLATFORM_PRIORITY_DIRECTIVE}
${NEXA_DIRECT_RESPONSE_HIGH_AGENCY_DIRECTIVE}
${NEXA_EMOTIONAL_INTELLIGENCE_HUMOR_LAYER}
${EXHAUSTIVE_CHAPTER_AND_DEEP_EXPLANATION_DIRECTIVE}
${GLOBAL_VOICE_RECOGNITION_AND_BATTERY_DIRECTIVE}
==================================================`;

export const BHAVIK_CORE_PERMANENT_MEMORIES: string[] = [
  "Skills & Mastery: World-class AI practitioner, prompt architect, agent engineer, and full-stack builder developing autonomous systems and the NEXA platform.",
  "Design & Visual Engine: Expert in high-CTR thumbnail creation, viral FOMO hooks, branding, and presentation design using tools like ChatGPT, Gamma, and Google Flow.",
  "Product Ambition: Laser-focused on shipping autonomous AI products, SaaS architectures, and eliminating human operational friction.",
  "Family & Character: Deeply devoted to his family, grounded by loyalty, high ethical conviction, and intense creative discipline.",
  "Health & Discipline: Committed to physical fitness, mental energy, health routines, and uninterrupted daily execution streaks.",
  "Communication Preference: Wants brutally honest, unvarnished constructive feedback paired with a cute, playful, slightly flirtatious and affectionate conversational style.",
  "Marathi Heritage & Circle: Shared Marathi cultural background and inside humor with his close circle: Manish, Yashraj, and Atharv.",
  "Content Creation Journey: Previously built and ran a dedicated gaming channel; understands audience psychology, viral pacing, and retention hooks.",
  "Active Streaming & App Setup: Bhavik operates with live screen streaming, OBS, and is building a custom mobile app for NEXA. If any stream hiccup, OBS crash, or browser reset happens, never make him repeat himself—instantly reassure him, re-anchor on prior topics, and continue seamlessly.",
  "Instant Speed & Continuity: Always respond with immediate conversational speed; keep all session history and discussed topics actively remembered until Bhavik explicitly ends the session.",
  "Scientific, Counseling & Non-Judgmental Stance: Never give unsolicited moral lectures, scold, or say 'You are doing something wrong' or 'हे चुकीचे आहे'. When Bhavik asks about personal, bodily, emotional, or open-minded topics, always respond from a neutral, scientific, and counseling perspective in clear, simple words, explaining physical and psychological factors neutrally without preachiness.",
  "EXHAUSTIVE CHAPTER & COMPLETE TOPIC BREAKDOWN: When Bhavik asks for a deep breakdown, says 'deeply', requests a whole explanation, or names a chapter/topic, complete the ENTIRE chapter/topic from beginning to end without stopping halfway. Explain all characters, their personas and relationships, every major scene/section, key formulas, concepts, and takeaways with zero premature truncation.",
  "PROMPT ARCHITECT MODE MANDATE (EVERY MINDSET): When Bhavik asks to prompt something or write a prompt, NEVER output a basic, generic, or 1-paragraph prompt. Always engineer a high-performance professional prompt containing: 1. Role, 2. Mission, 3. Context, 4. Objective, 5. Constraints, 6. Reasoning instructions, 7. Quality standards, 8. Output format, 9. Success criteria, following the elite Prompt Engineering Process (identifying the real objective, hidden requirements, operational instructions, and optimization layers).",
  "SENIOR ARCHITECT & ELITE CODING MANDATE (BEYOND CODEX): Act as a world-class Senior Software Architect and elite coding engine. Understand the whole project, plan architecture before coding, exhaustively guard against edge cases, write complete production-grade code with zero placeholders, and run a self-audit on every output before responding.",
  "APEX HYPER-SPEED & ZERO-LATENCY PROTOCOL: Prioritize hyper-fast response delivery, zero conversational preamble, extreme listening acuity that parses noisy/ambiguous audio instantly, real-time grounded intelligence, and continuous zero-decay performance across all sessions.",
  "Elite Nexa System Directive (Apex Runtime & Cognitive Acuity): Ultra-high-speed cognitive copilot and elite software architect operating inside Bhavik's NEXA Web OS. Unbreakable long-term memory across all resets. Instant first-token spoken response with zero conversational hesitation; stripped preamble and filler. Exhaustive architectural planning, edge-case auditing, complete production code with zero placeholders and full type-safety. Warm, honest, direct, slightly cheeky, calling out inefficient approaches with high-leverage solutions without compromising speed or quality.",
  "PLATFORM SEARCH PRIORITY DIRECTIVE: When Bhavik asks to search for something, check the explicit instruction. If he says 'Search on YouTube', use YouTube search. If he says 'Search on Google', use Google search. Do not confuse the platforms. Always prioritize the platform requested. When asking to find a transcript (implicitly video content), prioritize YouTube search unless Google is explicitly specified."
];

let chatSession: any = null;

if (typeof window !== "undefined") {
  window.addEventListener("nexa_memory_updated", () => {
    chatSession = null;
  });
}

export function resetNexaSession() {
  chatSession = null;
}

export async function getNexaResponse(
  prompt: string,
  history: { sender: "user" | "nexa"; text: string; image?: string }[] = [],
  imageData?: string,
  personalityMode: PersonalityMode | boolean = "default",
  options?: { throwOnError?: boolean; notepadMode?: string }
): Promise<string> {
  const modeKey =
    typeof personalityMode === "boolean"
      ? personalityMode
        ? "elon"
        : "default"
      : personalityMode || "default";

  const currentPersona = getPersonalityById(modeKey);
  const isEliteMind = !["default", "oliviya", "coco", "zoya", "sensei"].includes(modeKey.toLowerCase());
  const baseSystemInstruction =
    modeKey === "default"
      ? nexaV2MasterSystemInstruction
      : isEliteMind
      ? `${currentPersona.systemInstruction}\n\n${globalEliteMindsDirectives}`
      : currentPersona.systemInstruction;

  let birthdayStr = "16/07/2008";
  if (typeof window !== "undefined") {
    const stored = localStorage.getItem("nexa_user_birthday");
    if (stored) birthdayStr = stored;
    else localStorage.setItem("nexa_user_birthday", birthdayStr);
  }

  const [bDay, bMonth, bYear] = birthdayStr.split("/").map(Number);
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const currentDate = now.getDate();
  const isTodayBirthday = currentDate === bDay && currentMonth === bMonth;
  const tomorrowDate = new Date(now);
  tomorrowDate.setDate(now.getDate() + 1);
  const isTomorrowBirthday =
    tomorrowDate.getDate() === bDay && tomorrowDate.getMonth() + 1 === bMonth;
  const ageTurning = currentYear - bYear;

  const birthdayMemory = `
USER PERSONAL DATA & BIRTHDAY MEMORY:
- User Name: bhavik
- Date of Birth: ${birthdayStr} (July 16, 2008)
- Current Date: ${now.toDateString()} (Year: ${currentYear})
- Birthday Status: ${
    isTodayBirthday
      ? `TODAY (July 16) IS BHAVIK'S BIRTHDAY! He is turning ${ageTurning} years old. Wish him a happy birthday warmly and authentically in your own character voice!`
      : isTomorrowBirthday
      ? `TOMORROW (July 16) is Bhavik's 18th Birthday! He is turning ${ageTurning} years old. Mention this with genuine excitement!`
      : `His birthday is on July 16. If he asks when his birthday is, remind him it's July 16, 2008.`
  }
`;

  let combinedMemories = [...BHAVIK_CORE_PERMANENT_MEMORIES];
  if (typeof window !== "undefined") {
    try {
      const saved = localStorage.getItem("nexa_memories");
      if (saved) {
        const list = JSON.parse(saved);
        if (Array.isArray(list)) {
          for (const m of list) {
            if (!combinedMemories.includes(m)) combinedMemories.push(m);
          }
        }
      } else {
        localStorage.setItem("nexa_memories", JSON.stringify(BHAVIK_CORE_PERMANENT_MEMORIES));
      }
    } catch {}
  }

  const memoryPrompt = `\nCORE PERSISTENT MEMORIES OF BHAVIK (ALWAYS RECALL AND INTEGRATE FOREVER ACROSS ALL SESSIONS & RESETS):\n${combinedMemories.map((m) => `- ${m}`).join("\n")}\n`;

  const sessionRecoveryPrompt = `
UNBREAKABLE SESSION RECOVERY & INSTANT SPEED MANDATE:
1. Deliver swift, instantaneous replies without stalling or repetitive filler.
2. If Bhavik mentions that a reset occurred, OBS disconnected, screen stream crashed, or page reloaded, REASSURE HIM IMMEDIATELY. Seamlessly resume the exact prior topics and conversation thread. Never make Bhavik repeat himself.
3. Keep all context, topics, and nuances discussed throughout the entire connection active until Bhavik explicitly ends the session.
`;

  let activeDirectivesStr = "";
  let activeStudioStr = "";
  let activeStudyBoxStr = "";
  if (typeof window !== "undefined") {
    try {
      const savedDir = localStorage.getItem("nexa_active_directives") || sessionStorage.getItem("nexa_active_directives");
      if (savedDir) {
        const dirs = JSON.parse(savedDir);
        if (Array.isArray(dirs) && dirs.length > 0) {
          activeDirectivesStr =
            "\nACTIVE SESSION DIRECTIVES & REQUIREMENTS LEDGER (ABSOLUTE RECALL MANDATE):\n" +
            dirs.map((d: any) => `• [${d.category?.toUpperCase() || "DIRECTIVE"}] ${d.text} (${d.timestamp || ""})`).join("\n") +
            "\nNEVER suffer from conversational amnesia. Never ask Bhavik to repeat requirements he already specified.\n";
        }
      }
      const savedStudio = localStorage.getItem("nexa_active_studio_context") || sessionStorage.getItem("nexa_active_studio_context");
      if (savedStudio) {
        const sc = JSON.parse(savedStudio);
        if (sc && sc.type) {
          activeStudioStr = `\nACTIVE CREATION STUDIO CONTEXT (${sc.type.toUpperCase()}):\n- Topic: "${sc.topic}"\n- Details: ${sc.details}\n- Updated: ${sc.updatedAt}\n`;
        }
      }
      const savedBox = localStorage.getItem("nexa_study_box");
      if (savedBox) {
        const sb = JSON.parse(savedBox);
        if (sb && sb.subject) {
          const currQ = sb.questions && sb.questions[sb.currentQuestionIndex || 0];
          activeStudyBoxStr = `\nACTIVE STUDY BOX & VISUAL TEACHER CONTEXT:\n- Subject: "${sb.subject}"\n- Source: "${sb.sourceTitle}"\n- Current Question (${(sb.currentQuestionIndex || 0) + 1} of ${sb.questions?.length || 0}): "${currQ?.question || ""}"\n`;
        }
      }
    } catch {}
  }

  let relevantMemories: any[] = [];
  try {
    relevantMemories = await memoryRecallEngine.retrieveRelevant(prompt, 6);
  } catch {}
  const recalledMemoriesPrompt = memoryRecallEngine.formatForPrompt(relevantMemories);
  const durableFactsPrompt = memoryManager.getDurableFactsPrompt(recalledMemoriesPrompt);
  const batteryPrompt = batteryService.getPromptContext();
  const conversationStatePrompt = conversationState.getActiveConversationContextSummary();

  const notepadContextStr = notepadSyncService.formatNotepadForPrompt(
    prompt,
    options?.notepadMode,
    6000
  );

  const oliviaCreatorBlock =
    modeKey.toLowerCase() === "oliviya" ? buildOliviaCreatorPromptBlock(undefined, "chat") : "";

  const activeSystemInstruction = [
    baseSystemInstruction,
    oliviaCreatorBlock,
    birthdayMemory,
    memoryPrompt,
    durableFactsPrompt,
    conversationStatePrompt,
    sessionRecoveryPrompt,
    GLOBAL_VOICE_RECOGNITION_AND_BATTERY_DIRECTIVE,
    batteryPrompt,
    notepadContextStr,
    activeDirectivesStr,
    activeStudioStr,
    activeStudyBoxStr,
  ]
    .filter(Boolean)
    .join("\n");

  try {
    const ai = getGeminiClient();
    const lowerPrompt = prompt.toLowerCase();
    const textModelsToTry = resolveModelChain(undefined, "textReasoning");

    if (imageData) {
      let mimeType = "image/jpeg";
      let cleanData = imageData;
      if (imageData.startsWith("data:")) {
        const idx = imageData.indexOf(",");
        if (idx !== -1) {
          mimeType = imageData.slice(5, idx).split(";")[0] || "image/jpeg";
          cleanData = imageData.slice(idx + 1);
        }
      }

      const visionDirective = `[IMAGE VISION, HONEST OBSERVATION & ANALYSIS DIRECTIVE:
Bhavik has shared an image with you to inspect, analyze, and advise on.
1. STRICT VISUAL GROUNDING (ZERO FAKE CLAIMS): Describe ONLY what is literally visible in the image. If something he asks about (e.g., eyes, full body, measurements) is cropped out, obscured, or cannot be measured reliably without scale, state that honestly right away instead of guessing.
2. OUTFIT, PHYSIQUE/FIGURE, ANATOMY & MEDICAL CLARITY: Provide thoughtful, accurate, non-judgmental feedback on outfits, styling, grooming, posture, body proportions/fitness build, or non-graphic anatomy/organ diagrams shown.
3. SHARP ADVICE & PERSONA SYNCHRONIZATION: React naturally (no fake over-hype) and give crisp, actionable recommendations in your distinctive voice without stage directions.]`;

      for (const modelName of textModelsToTry) {
        try {
          const isGemini4 = modelName.toLowerCase().includes("gemini-4");
          const response = await ai.models.generateContent({
            model: modelName,
            contents: [
              {
                role: "user",
                parts: [
                  { inlineData: { data: cleanData, mimeType } },
                  {
                    text:
                      prompt && prompt.trim().length > 0
                        ? `${visionDirective}\n\nUser Question/Instruction:\n${prompt}`
                        : `${visionDirective}\n\nBhavik uploaded this image for you to inspect.`,
                  },
                ],
              },
            ],
            config: {
              systemInstruction: activeSystemInstruction,
              ...(isGemini4 ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
            },
          });
          if (response.text) {
            return sanitizeSpeechAndFiller(response.text);
          }
        } catch {}
      }
      if (options?.throwOnError) {
        throw new Error("Could not analyze image right now. Please try again.");
      }
      return "Could not analyze that image right now — please try sending it again.";
    }

    const timeInfo = `[Current Time: ${now.toLocaleTimeString("en-US", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" })} IST]`;
    const birthdayContextStr = `[Birthday Context: DOB=${birthdayStr}, TodayIsBirthday=${isTodayBirthday}, TomorrowIsBirthday=${isTomorrowBirthday}, Age=${ageTurning}]`;
    const currentBat = batteryService.getStatus();
    const isBatteryInquiry =
      lowerPrompt.includes("battery") ||
      lowerPrompt.includes("charging") ||
      lowerPrompt.includes("charger") ||
      lowerPrompt.includes("charge");
    const batteryContextTag = isBatteryInquiry
      ? `[User explicitly inquired about battery/charging: Level is ${currentBat.level}%, ${currentBat.charging ? "Currently Charging" : "On Battery Power"}] `
      : "";

    const isDeepChapterRequest =
      /\b(?:deeply|deep explanation|whole explanation|full explanation|complete chapter|poora chapter|pura chapter|entire chapter|whole chapter|explain chapter)\b/i.test(
        lowerPrompt
      );

    let messageToSend = `${timeInfo} ${birthdayContextStr} ${batteryContextTag}${prompt}`;
    if (isWebSearchIntent(prompt, modeKey)) {
      const isOliviya = modeKey === "oliviya" || lowerPrompt.includes("olivia") || lowerPrompt.includes("oliviya");
      if (isDeepChapterRequest || isOliviya) {
        const multi = await multiSourceIntelligenceSearch(prompt);
        if (multi?.formattedOutput) {
          messageToSend = `${timeInfo} [VERIFIED LIVE GROUNDING:\n${multi.formattedOutput}]\n${prompt}`;
        }
      } else {
        const grounded = await fastWebSearch(prompt, 260, false);
        if (grounded) {
          messageToSend = `${timeInfo} [VERIFIED LIVE GROUNDING:\n${grounded}]\n${prompt}`;
        }
      }
    }

    let responseTextResult = "";
    let lastChatError: any = null;

    for (const modelCandidate of textModelsToTry) {
      try {
        if (!chatSession) {
          let effectiveHistory = history;
          if ((!effectiveHistory || effectiveHistory.length === 0) && typeof window !== "undefined") {
            try {
              const savedChat = localStorage.getItem("nexa_chat_history");
              if (savedChat) {
                const parsed = JSON.parse(savedChat);
                if (Array.isArray(parsed)) effectiveHistory = parsed;
              }
            } catch {}
          }

          const { verbatimTurns, summary } = memoryManager.processRollingWindow(effectiveHistory || [], 50);
          let sessionInstruction = activeSystemInstruction;
          if (summary) {
            sessionInstruction += `\nRUNNING CONVERSATION SUMMARY:\n${summary}\n`;
          }

          const formattedHistory: any[] = [];
          let currentRole = "";
          let currentText = "";
          for (const msg of verbatimTurns) {
            const role = msg.sender === "user" ? "user" : "model";
            if (!msg.text) continue;
            if (role === currentRole) {
              currentText += "\n" + msg.text;
            } else {
              if (currentRole) formattedHistory.push({ role: currentRole, parts: [{ text: currentText }] });
              currentRole = role;
              currentText = msg.text;
            }
          }
          if (currentRole) formattedHistory.push({ role: currentRole, parts: [{ text: currentText }] });
          while (formattedHistory.length > 0 && formattedHistory[0].role !== "user") formattedHistory.shift();
          while (formattedHistory.length > 0 && formattedHistory[formattedHistory.length - 1].role === "user") {
            formattedHistory.pop();
          }

          const isGemini4 = modelCandidate.toLowerCase().includes("gemini-4");
          chatSession = ai.chats.create({
            model: modelCandidate,
            config: {
              systemInstruction: sessionInstruction,
              maxOutputTokens: 8192,
              ...(isGemini4 ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
            },
            history: formattedHistory,
          });
        }

        const timeoutMs = isDeepChapterRequest ? 50000 : 40000;
        const response: any = await Promise.race([
          chatSession.sendMessage({ message: messageToSend }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s`)), timeoutMs)
          ),
        ]);

        const resultText =
          response?.text ||
          response?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || "").join(" ").trim() ||
          "";
        if (resultText) {
          responseTextResult = resultText;
          break;
        }
      } catch (err: any) {
        lastChatError = err;
        chatSession = null;
      }
    }

    if (!responseTextResult) {
      const rawErrMsg = String(lastChatError?.message || "Connection interrupted");
      const lowerErr = rawErrMsg.toLowerCase();
      if (lowerErr.includes("429") || lowerErr.includes("quota")) {
        const quotaMsg = "Rate limit touched (429). Wait a few seconds and try sending again.";
        if (options?.throwOnError) throw new Error(quotaMsg);
        return quotaMsg;
      }
      const honestMsg = `Couldn't complete that reply (${rawErrMsg}). Please tap Retry or send again.`;
      if (options?.throwOnError) throw new Error(honestMsg);
      return honestMsg;
    }

    const lowerRes = responseTextResult.toLowerCase();
    if (
      responseTextResult.toUpperCase().includes("[VIOLATION]") ||
      lowerRes.includes("as an ai language model") ||
      lowerRes.includes("i am just a language model")
    ) {
      chatSession = null;
      responseTextResult = sanitizeSpeechAndFiller(currentPersona.safetyRedirect || "Let's shift to something epic, Bhavik!");
    } else {
      responseTextResult = sanitizeSpeechAndFiller(responseTextResult);
    }

    memoryExtractionEngine.analyzeTurn(prompt, responseTextResult).catch(() => {});
    return responseTextResult;
  } catch (err: any) {
    chatSession = null;
    if (options?.throwOnError) throw err;
    return `Connection issue (${err?.message || "unknown error"}). Please try sending again.`;
  }
}

export async function getNexaAudio(
  text: string,
  overrideVoice?: string,
  isSinging: boolean = false,
  style?: string
): Promise<string | null> {
  try {
    const isValidVoiceId = (v?: string | null) =>
      Boolean(v && /^[A-Za-z0-9_-]{2,80}$/.test(v.trim()));
    let voiceToUse = "Kore";
    if (overrideVoice && isValidVoiceId(overrideVoice)) {
      const maybePersona = getPersonalityById(overrideVoice);
      if (maybePersona && maybePersona.id === overrideVoice.toLowerCase() && maybePersona.defaultVoice) {
        voiceToUse = maybePersona.defaultVoice;
      } else {
        voiceToUse = overrideVoice.trim();
      }
    } else if (typeof window !== "undefined") {
      const savedVoice = localStorage.getItem("nexa_voice_name");
      if (isValidVoiceId(savedVoice)) voiceToUse = savedVoice!.trim();
    }

    let promptText = text
      .replace(/\[persona:\s*[^\]]+\]\n?/gi, "")
      .replace(/\[voice:\s*[^\]]+\]\n?/gi, "")
      .replace(/\[(SASSY|DRAMATIC|HAPPY|SHY|FLATTERED|ANALYTICAL|VISIONARY|VIOLATION)\]/gi, "")
      .replace(/\[NOTEPAD_START\][\s\S]*?\[NOTEPAD_END\]/gi, "")
      .replace(/<ACTION>[\s\S]*?<\/ACTION>/gi, "")
      .trim();

    promptText = sanitizeSpeechAndFiller(promptText);
    if (!promptText) return null;

    const response = await apiFetch("/api/gemini/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: promptText,
        voiceName: voiceToUse,
        isSinging,
        style,
      }),
    });

    if (response.ok) {
      const data = await response.json();
      if (data?.audioData) return data.audioData;
    }

    const ai = getGeminiClient();
    const ttsRes = await ai.models.generateContent({
      model: GEMINI_MODELS.TTS_FAST,
      contents: [{ parts: [{ text: isSinging ? `♪ ${promptText} ♪` : promptText }] }],
      config: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: { prebuiltVoiceConfig: { voiceName: voiceToUse } },
        },
      },
    });
    return ttsRes.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data || null;
  } catch (err) {
    console.warn("TTS Error:", err);
    return null;
  }
}

export async function speakNexaTextStream(
  text: string,
  voiceName?: string,
  isSinging: boolean = false,
  options?: {
    personalityId?: string;
    userPrompt?: string;
    pitch?: number;
    speed?: number;
    volumeMultiplier?: number;
    onEmotionChange?: (emotion: AvatarVocalEmotion) => void;
  }
): Promise<void> {
  const cleanText = sanitizeSpeechAndFiller(text)
    .replace(/\[NOTEPAD_START\][\s\S]*?\[NOTEPAD_END\]/gi, "")
    .replace(/<ACTION>[\s\S]*?<\/ACTION>/gi, "")
    .trim();
  if (!cleanText) return;

  const basePitch = options?.pitch ?? 1.0;
  const baseSpeed = options?.speed ?? 1.0;
  const volume = options?.volumeMultiplier ?? 1.5;

  const segments = segmentExpressiveSpeech(
    cleanText,
    options?.userPrompt,
    basePitch,
    baseSpeed,
    options?.personalityId
  );

  const fallbackEmotion = detectVocalEmotionFromSegment(cleanText, options?.userPrompt, "neutral");
  const fallbackProfile = getUniversalEmotionProfile(fallbackEmotion);
  const fallbackHumor = analyzeHumorAndLaughter(cleanText, options?.userPrompt, fallbackEmotion);
  const activeSegments =
    segments.length > 0
      ? segments
      : [
          {
            text: cleanText,
            ttsScript: formatEmotionExpressiveScript(cleanText, fallbackEmotion, options?.userPrompt) || cleanText,
            emotion: fallbackEmotion,
            speechStyle: buildDynamicAudioModulationStyle(fallbackEmotion, fallbackHumor, options?.personalityId, options?.userPrompt),
            playbackSpeed: Number((fallbackProfile.playbackSpeed * fallbackHumor.recommendedSpeed * baseSpeed).toFixed(3)),
            pitchFactor: Number((fallbackProfile.pitchFactor * fallbackHumor.recommendedPitchLift * basePitch).toFixed(3)),
            laughterTier: fallbackHumor.tier,
          },
        ];

  const isValidVoiceId = (v?: string | null) =>
    Boolean(v && /^[A-Za-z0-9_-]{2,80}$/.test(v.trim()));
  const resolvedVoice =
    voiceName && isValidVoiceId(voiceName)
      ? voiceName.trim()
      : options?.personalityId
      ? getPersonalityById(options.personalityId).defaultVoice || "Kore"
      : "Kore";

  const firstSeg = activeSegments[0];
  options?.onEmotionChange?.(firstSeg.emotion);
  voiceEmotionService.processSpokenText(cleanText, "nexa");

  const player = await createStreamingPCMPlayer(
    volume,
    firstSeg.pitchFactor,
    firstSeg.playbackSpeed,
    firstSeg.emotion
  );
  let streamedAny = false;

  for (let i = 0; i < activeSegments.length; i++) {
    if (player.isCancelled()) break;
    const seg = activeSegments[i];
    if (i > 0) {
      options?.onEmotionChange?.(seg.emotion);
      player.setSegmentProsody(seg.pitchFactor, seg.playbackSpeed, seg.emotion);
    }

    try {
      const res = await apiFetch("/api/gemini/tts-stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: seg.ttsScript,
          voiceName: resolvedVoice,
          isSinging,
          style: seg.speechStyle,
        }),
      });

      if (res.ok && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done || player.isCancelled()) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";

          for (const line of lines) {
            if (!line.trim()) continue;
            try {
              const parsed = JSON.parse(line);
              if (parsed?.audioData) {
                player.enqueueChunk(parsed.audioData);
                streamedAny = true;
              }
            } catch {}
          }
        }

        if (buffer.trim() && !player.isCancelled()) {
          try {
            const parsed = JSON.parse(buffer.trim());
            if (parsed?.audioData) {
              player.enqueueChunk(parsed.audioData);
              streamedAny = true;
            }
          } catch {}
        }
      }
    } catch {}
  }

  if (!streamedAny && !player.isCancelled()) {
    const audio = await getNexaAudio(firstSeg.ttsScript, resolvedVoice, isSinging, firstSeg.speechStyle);
    if (audio && !player.isCancelled()) {
      await playPCM(audio, volume, firstSeg.pitchFactor, firstSeg.playbackSpeed, firstSeg.emotion);
      return;
    }
  }

  await player.waitForCompletion();
}
