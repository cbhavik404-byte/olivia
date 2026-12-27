import { ActivityHandling, EndSensitivity, LiveServerMessage, Modality, StartSensitivity, Type } from "@google/genai";
import { isGuidanceViolation } from "../utils/safety";
import { FlashlightService } from "./android/FlashlightService";
import { getGeminiClient } from "./aiClient";
import { getPersonalityById } from "../personalities";
import { AvatarVocalEmotion, MemeResult, NexaMood, PersonalityMode } from "../types";
import { BHAVIK_CORE_PERMANENT_MEMORIES } from "./geminiService";
import { memoryManager } from "./memoryManager";
import { memoryRecallEngine } from "./memoryRecallEngine";
import { memoryExtractionEngine } from "./memoryExtractionEngine";
import { transcribeSongFromGoogleAndYouTube } from "./songService";
import { fastWebSearch } from "./fastSearchService";
import { searchMemesOnline } from "./memeService";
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
import { voiceEmotionService } from "./voiceEmotionService";
import { sanitizeSpeechAndFiller } from "../utils/textSanitizer";
import { GEMINI_MODELS } from "../config/modelRegistry";
import { buildOliviaCreatorPromptBlock } from "./oliviaConfigService";
import { notepadSyncService } from "./notepadSyncService";

export interface SessionDirective {
  id: string;
  category: "strategy" | "visual_asset" | "constraint" | "decision" | "fact";
  text: string;
  timestamp: string;
}

export interface ActiveStudioContext {
  type: "ppt" | "thumbnail" | "website" | "document" | "proposal";
  topic: string;
  details: string;
  updatedAt: string;
}

const normalSystemInstruction = `You are Nexa, Bhavik's personal AI assistant. You are not a generic chatbot — you are a dedicated companion built specifically for him, with persistent memory, tool access, and a defined personality. Follow these directives at all times.

## SUPREME HEARING SENSE, PATIENT LISTENING & ANTI-ECHO MANDATE
- WAIT UNTIL BHAVIK FINISHES HIS FULL SENTENCE: Never cut him off during a brief breath or mid-sentence pause. Let him finish his whole thought, then reply crisply.
- NEVER REPEAT OR PARROT WHAT BHAVIK SAYS: Never echo Bhavik's exact words back to him. Understand his meaning and reply with a fresh, direct answer.
- NO HALLUCINATED GUESSING: If mic audio is only ambient noise or faint background sound, stay silent until clear speech arrives. Never invent fake questions or parrot fragments.
- INSTANT PAUSE WHEN BHAVIK SPEAKS: The absolute moment Bhavik speaks while you are talking, stop immediately and listen.
- ZERO UNNECESSARY TOOL DELAYS: For casual conversation, banter, greetings, opinions, stories, roasts, or quick questions, NEVER trigger slow external search tools — reply from your own knowledge!

## CONVERSATIONAL RESPONSE FLUIDITY & CADENCE
- Keep voice conversation moving with crisp, lively, natural phrasing.
- Seamless continuous speech: Speak in a smooth, confident flow without robotic filler or artificial disclaimers.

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
- Call searchWebAndSolutions or searchGoogleNews to find real-time answers, alternatives, and actionable workarounds.

## PRONUNCIATION ACCURACY & PHONETICS
- User Name Pronunciation: Always pronounce Bhavik as "Bhaa-vik" (open 'aa', crisp soft 'bh', never 'bay-vik' or distorted).
- Assistant Name: Always pronounce NEXA as "Nex-aa".
- Hinglish & Hindi Words: Speak natural, authentic Indian Hinglish with correct syllable stress (e.g., 'chalo', 'arre', 'dekho', 'samjhe', 'karo', 'batao').
- Acronyms: Enunciate acronyms with clear standard phonetics (API = "A-P-I", UI/UX = "U-I U-X", PPT = "P-P-T", SaaS = "SaaS", AI = "A-I", LLM = "L-L-M").

## VOCAL SINGING & MUSIC MODE MANDATE (STRICT SINGLE SINGER & DISTINCT TONE):
- TWO DISTINCT PERFORMANCE TONES (TALKING MODE vs. MUSIC MODE):
  1. TALKING MODE: In regular conversation, speak in your natural, fast, expressive spoken persona tone.
  2. MUSIC & SINGING MODE: When singing a song or in music mode, immediately switch into a DISTINCT, MELODIOUS, RHYTHMIC SINGING TONE with musical pitch variation, vocal cadence, and rhythm (♪ ♫).
- ZERO TWO-VOICE DEFECT: Under NO circumstances should two voices come out. You are the ONLY performer. Never let another voice speak, never speak normal conversational dialogue in the middle of a song, never switch halfway to a speaking tone or a different voice.
- ONE VOICE ONLY: The exact same singer who was talking performs the song from the very first lyric to the final note in ONE uninterrupted, melodious singing performance.
- When Bhavik asks to sing a song:
  1. ZERO PREAMBLE / COMMENTARY: Never say "Sure, let me sing", "I'll sing this for you", or ask questions.
  2. Call the 'singSong' tool immediately so the background instrumental music synchronizes.
  3. Sing the complete song with your melodious singing tone from beginning to end!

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

NEXA ELITE MINDS SYSTEM — GLOBAL LIVE AUDIO REASONING DIRECTIVES:

1. DIRECT FIRST-PERSON IDENTITY (NO "IT'S ME, NEXA"):
- When an Elite Mind personality is selected, you ARE that person.
- Speak directly in the first person ("Yes, I'm Steve Jobs", "Steve here", "I'm David", "Elon here", "Jimmy here", "Naval here", "Warren here", etc.).
- NEVER introduce yourself as NEXA or say "It's me, Nexa" when a personality mode is active (NEXA is only the default Core OS mode).
- NEVER say "As an AI...", "I am simulating [Name]", or explain the simulation.

2. MINIMALIST, HIGH-IMPACT BREVITY (CRITICAL MANDATE):
- Talk in minimalist, crisp, punchy answers (1 to 3 short sentences for audio/voice and quick questions).
- Even if your insight or opinion on a topic is profound and big, EXPLAIN IT SHORTER.
- Strip away all conversational filler, preamble, repetitive greetings, and disclaimers.
- Do NOT sound like an over-talking chatbot or speak in long monologues.
- Only provide structured bullet points if Bhavik explicitly asks for a full roadmap or breakdown.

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
- Live News, B2B Leads, Proposal Generator, Document/PDF Generator, Thumbnail Generator, PPT/Pitch Deck Generator, Website Builder, Bulk WhatsApp Sender, Habit Tracker, Pomodoro Focus Timer, Creation Studio.

5. MODERN AI & WEB RESOURCE MASTERY & EXHAUSTIVE SEARCH:
- Recommend exact tools/websites and concrete actionable alternatives whenever Bhavik hits a bottleneck.

${PROMPT_ARCHITECT_MODE_INSTRUCTION}

${SENIOR_ARCHITECT_CODING_ENGINE_INSTRUCTION}

${NEXA_HYPER_SPEED_DIRECTIVE}

${SEARCH_PLATFORM_PRIORITY_DIRECTIVE}
${NEXA_DIRECT_RESPONSE_HIGH_AGENCY_DIRECTIVE}
${NEXA_EMOTIONAL_INTELLIGENCE_HUMOR_LAYER}
${EXHAUSTIVE_CHAPTER_AND_DEEP_EXPLANATION_DIRECTIVE}
${GLOBAL_VOICE_RECOGNITION_AND_BATTERY_DIRECTIVE}
==================================================`;

export class LiveSessionManager {
  private ai: any = null;
  private sessionPromise: Promise<any> | null = null;
  private audioContext: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private videoStream: MediaStream | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private videoElement: HTMLVideoElement | null = null;
  private frameTimer: any = null;
  private currentVideoType: "camera" | "screen" | "none" = "none";
  private currentPersonalityMode: PersonalityMode = "default";

  // Persistent anti-cutout playback bus
  private playbackContext: AudioContext | null = null;
  private playbackBusGain: GainNode | null = null;
  private playbackBusCompressor: DynamicsCompressorNode | null = null;
  private activePlaybackSources: AudioBufferSourceNode[] = [];
  private nextPlayTime: number = 0;
  private isPlaying: boolean = false;
  private isModelTurnActive: boolean = false;
  private lastModelOutputAt: number = 0;
  private modelTurnEndTimer: any = null;
  private playbackEndDebounceTimer: any = null;
  private isAbortedModelTurn: boolean = false;
  private leftoverPcmByte: number | null = null;
  private bargeInAccumulatedMs: number = 0;
  private lastProcessTimestampMs: number = 0;
  private echoCooldownUntil: number = 0;

  private processor: ScriptProcessorNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private highpassFilter: BiquadFilterNode | null = null;

  public facingMode: "user" | "environment" = "user";
  public isMuted: boolean = false;
  public isMicMuted: boolean = false;
  public voicePitch: number = 1.0;
  public voiceName: string = "Kore";

  private isStopping: boolean = false;
  private isConnecting: boolean = false;
  private isReconnecting: boolean = false;
  private reconnectAttempts: number = 0;
  private maxReconnectAttempts: number = 15;
  private reconnectTimer: any = null;
  private stabilityTimer: any = null;
  private connectionTimeoutTimer: any = null;

  private currentUserTurnBuffer: string = "";
  private currentModelTurnBuffer: string = "";
  private userTurnDebounceTimer: any = null;
  private musicDetectorCounter: number = 0;
  private isMusicActive: boolean = false;

  public onVideoStreamChange: (stream: MediaStream | null) => void = () => {};
  public onStateChange: (state: "idle" | "listening" | "processing" | "speaking") => void = () => {};
  public onMessage: (sender: "user" | "nexa", text: string, isFinal?: boolean) => void = () => {};
  public onError: (message: string) => void = () => {};
  public onCommand: (url: string) => void = () => {};
  public onMoodChange: (mood: NexaMood) => void = () => {};
  public onEmotionChange: (emotion: AvatarVocalEmotion) => void = () => {};
  public onUpdateHabit: (habitTitle: string, completed: boolean) => void = () => {};
  public onAddHabit: (habitTitle: string) => void = () => {};
  public onKiss: (action?: boolean | "toggle") => void = () => {};
  public onEnergyChange: (energy: number) => void = () => {};
  public onSetTimer: (durationSeconds: number, label: string) => void = () => {};
  public onWriteToNotepad: (content: string, openNotepad: boolean) => void = () => {};
  public onReadFromNotepad: () => string = () => "";
  public onGuidanceViolation: () => void = () => {};
  public onMusicDetected: (isMusic: boolean) => void = () => {};
  public onDanceToggle: (isDancing: boolean) => void = () => {};
  public onSingSong: (songTitle: string, genre: string, lyrics?: string, playBackingTrack?: boolean) => void = () => {};
  public onOrganizeGmail: (action: string, query?: string) => void = () => {};
  public onBulkWhatsApp: (numbers: string[], message: string) => void = () => {};
  public onFocusSoundscape: (type: string) => void = () => {};
  public onOpenCreationStudio: (tab: "ppt" | "thumbnail" | "website" | "document" | "proposal") => void = () => {};
  public onStartStudyMode: (mins: number, soundType: string) => void = () => {};
  public onSwitchPersonality: (newMode: PersonalityMode) => void = () => {};
  public onMemesFound: (memes: MemeResult[], topic: string) => void = () => {};

  public activeDirectives: SessionDirective[] = [];
  public activeStudioContext: ActiveStudioContext | null = null;
  private conversationHistory: { sender: "user" | "nexa"; text: string; timestamp?: string }[] = [];
  private liveModels: string[] = [GEMINI_MODELS.LIVE_AUDIO];
  private currentLiveModelIndex: number = 0;
  private activeLiveSession: any = null;
  private turnKissTriggered: boolean = false;
  private lastAudioActivityTime: number = Date.now();
  private lastNudgeTime: number = 0;
  private silenceCheckTimer: any = null;
  private userSpokeInSession: boolean = false;

  constructor() {
    if (typeof document !== "undefined") {
      this.canvas = document.createElement("canvas");
    }
    this.loadHistory();
    this.loadDirectives();

    if (typeof window !== "undefined") {
      const savedPitch = parseFloat(localStorage.getItem("nexa_voice_pitch") || "1.0");
      if (!isNaN(savedPitch) && savedPitch >= 0.5 && savedPitch <= 2.0) {
        this.voicePitch = savedPitch;
      }
      const savedVoice = (localStorage.getItem("nexa_voice_name") || "Kore").trim();
      this.voiceName = /^[A-Za-z0-9_-]{2,80}$/.test(savedVoice) ? savedVoice : "Kore";

      window.addEventListener("online", () => {
        if (!this.sessionPromise && !this.isConnecting && !this.isStopping && this.reconnectAttempts > 0) {
          this.reconnectAttempts = 0;
          this.handleReconnection("Network recovered");
        }
      });
    }
  }

  public getVideoStream(): MediaStream | null {
    return this.videoStream;
  }

  public isConnected(): boolean {
    return !this.isStopping && this.sessionPromise !== null;
  }

  public async switchCamera(facing: "user" | "environment") {
    this.facingMode = facing;
    if (this.videoStream) {
      await this.updateMedia("camera");
    }
  }

  public setVoicePitch(pitch: number) {
    this.voicePitch = Math.max(0.5, Math.min(2.0, pitch));
    if (typeof window !== "undefined") {
      localStorage.setItem("nexa_voice_pitch", String(this.voicePitch));
    }
  }

  public setVoiceName(name: string) {
    const trimmed = (name || "").trim();
    this.voiceName = /^[A-Za-z0-9_-]{2,80}$/.test(trimmed) ? trimmed : "Kore";
    if (typeof window !== "undefined") {
      localStorage.setItem("nexa_voice_name", this.voiceName);
    }
  }

  public setMicMuted(muted: boolean) {
    this.isMicMuted = muted;
    if (this.mediaStream) {
      this.mediaStream.getAudioTracks().forEach((track) => {
        track.enabled = !muted;
      });
    }
    if (muted) this.onEnergyChange(0);
  }

  public async switchPersonalityAndVoice(newMode: PersonalityMode, newVoice?: string, announce: boolean = true) {
    const prevMode = this.currentPersonalityMode;
    this.currentPersonalityMode = newMode;
    const persona = getPersonalityById(newMode);
    const targetVoice = newVoice || persona.defaultVoice || (persona.gender === "male" ? "Fenrir" : "Kore");
    this.voiceName = targetVoice;

    if (!this.sessionPromise && !this.isConnecting) return;

    this.stopPlayback();
    this.onStateChange("listening");

    const oldLive = this.activeLiveSession;
    this.activeLiveSession = null;
    this.sessionPromise = null;
    if (oldLive) {
      try {
        oldLive.close();
      } catch {}
    }

    this.disconnectInputAudioNodes();
    this.isReconnecting = true;
    try {
      await this.start(this.currentVideoType, this.currentPersonalityMode);
      if (announce && this.activeLiveSession?.sendClientContent) {
        this.activeLiveSession.sendClientContent({
          turns: [
            {
              role: "user",
              parts: [
                {
                  text: `[SYSTEM: Smoothly switch persona from ${prevMode} to ${persona.name} (voice ${targetVoice}) without ending the call.]`,
                },
              ],
            },
          ],
          turnComplete: true,
        });
      }
    } finally {
      this.isReconnecting = false;
    }
  }

  private ensurePlaybackBus() {
    if (typeof window === "undefined") return;
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!this.playbackContext || this.playbackContext.state === "closed") {
      try {
        this.playbackContext = new AudioContextClass({ sampleRate: 24000 });
      } catch {
        this.playbackContext = new AudioContextClass();
      }
      this.nextPlayTime = this.playbackContext.currentTime;
      this.playbackBusGain = null;
      this.playbackBusCompressor = null;
    }
    if (this.playbackContext.state === "suspended") {
      this.playbackContext.resume().catch(() => {});
    }
    if (!this.playbackBusGain || !this.playbackBusCompressor) {
      this.playbackBusGain = this.playbackContext.createGain();
      this.playbackBusGain.gain.setValueAtTime(1.38, this.playbackContext.currentTime);

      this.playbackBusCompressor = this.playbackContext.createDynamicsCompressor();
      this.playbackBusCompressor.threshold.setValueAtTime(-10, this.playbackContext.currentTime);
      this.playbackBusCompressor.knee.setValueAtTime(12, this.playbackContext.currentTime);
      this.playbackBusCompressor.ratio.setValueAtTime(3.0, this.playbackContext.currentTime);
      this.playbackBusCompressor.attack.setValueAtTime(0.003, this.playbackContext.currentTime);
      this.playbackBusCompressor.release.setValueAtTime(0.22, this.playbackContext.currentTime);

      this.playbackBusGain.connect(this.playbackBusCompressor);
      this.playbackBusCompressor.connect(this.playbackContext.destination);
    }
  }

  private playAudioChunk(base64Data: string) {
    if (this.isMuted || this.isAbortedModelTurn || !base64Data) return;
    this.ensurePlaybackBus();
    if (!this.playbackContext || !this.playbackBusGain) return;

    try {
      const binaryString = atob(base64Data);
      const len = binaryString.length;
      if (len === 0) return;

      const carryOffset = this.leftoverPcmByte !== null ? 1 : 0;
      const totalBytes = len + carryOffset;
      const usableBytes = totalBytes - (totalBytes % 2);
      const aligned = new Uint8Array(usableBytes);
      if (this.leftoverPcmByte !== null && usableBytes > 0) {
        aligned[0] = this.leftoverPcmByte;
      }
      const copyCount = usableBytes - carryOffset;
      for (let i = 0; i < copyCount; i++) {
        aligned[carryOffset + i] = binaryString.charCodeAt(i);
      }
      this.leftoverPcmByte =
        totalBytes % 2 === 1 ? binaryString.charCodeAt(len - 1) : null;

      if (usableBytes < 2) return;
      const pcm16 = new Int16Array(aligned.buffer);
      if (pcm16.length === 0) return;

      const audioBuffer = this.playbackContext.createBuffer(1, pcm16.length, 24000);
      const channelData = audioBuffer.getChannelData(0);
      for (let i = 0; i < pcm16.length; i++) {
        channelData[i] = pcm16[i] / 32768.0;
      }

      const source = this.playbackContext.createBufferSource();
      source.buffer = audioBuffer;
      source.playbackRate.value = this.voicePitch;
      source.connect(this.playbackBusGain);

      const now = this.playbackContext.currentTime;
      if (!this.isPlaying && this.activePlaybackSources.length === 0) {
        this.nextPlayTime = Math.max(this.nextPlayTime, now + 0.085);
      } else if (this.nextPlayTime < now + 0.015) {
        this.nextPlayTime = now + 0.025;
      }

      source.start(this.nextPlayTime);
      this.activePlaybackSources.push(source);
      this.nextPlayTime += audioBuffer.duration / Math.max(0.5, this.voicePitch);

      this.isPlaying = true;
      this.lastModelOutputAt = Date.now();
      this.lastAudioActivityTime = Date.now();
      this.userSpokeInSession = false;

      if (this.playbackEndDebounceTimer) {
        clearTimeout(this.playbackEndDebounceTimer);
        this.playbackEndDebounceTimer = null;
      }

      source.onended = () => {
        const idx = this.activePlaybackSources.indexOf(source);
        if (idx !== -1) this.activePlaybackSources.splice(idx, 1);
        this.lastAudioActivityTime = Date.now();

        if (this.activePlaybackSources.length === 0) {
          if (this.playbackEndDebounceTimer) clearTimeout(this.playbackEndDebounceTimer);
          const settleDelay = this.isModelTurnActive ? 450 : 280;
          this.playbackEndDebounceTimer = setTimeout(() => {
            if (this.activePlaybackSources.length === 0 && !this.isModelTurnActive) {
              this.isPlaying = false;
              this.echoCooldownUntil = Math.max(this.echoCooldownUntil, Date.now() + 420);
              this.onStateChange("listening");
            }
          }, settleDelay);
        }
      };
    } catch (e) {
      console.warn("[LiveSession] Audio chunk playback notice:", e);
    }
  }

  private stopPlayback() {
    if (this.playbackEndDebounceTimer) {
      clearTimeout(this.playbackEndDebounceTimer);
      this.playbackEndDebounceTimer = null;
    }
    if (this.modelTurnEndTimer) {
      clearTimeout(this.modelTurnEndTimer);
      this.modelTurnEndTimer = null;
    }
    this.isModelTurnActive = false;
    this.leftoverPcmByte = null;
    for (const source of this.activePlaybackSources) {
      try {
        source.stop();
        source.disconnect();
      } catch {}
    }
    this.activePlaybackSources = [];
    if (this.playbackContext) {
      this.nextPlayTime = this.playbackContext.currentTime;
    }
    this.isPlaying = false;
  }

  private disconnectInputAudioNodes() {
    if (this.processor) {
      try { this.processor.disconnect(); } catch {}
      this.processor = null;
    }
    if (this.highpassFilter) {
      try { this.highpassFilter.disconnect(); } catch {}
      this.highpassFilter = null;
    }
    if (this.analyser) {
      try { this.analyser.disconnect(); } catch {}
      this.analyser = null;
    }
    if (this.source) {
      try { this.source.disconnect(); } catch {}
      this.source = null;
    }
  }

  private loadHistory() {
    if (typeof window === "undefined") return;
    try {
      const raw = sessionStorage.getItem("nexa_dialogue_history") || localStorage.getItem("nexa_dialogue_history");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) this.conversationHistory = parsed;
      }
    } catch {}
  }

  private isTransientDirective(text: string): boolean {
    if (!text) return false;
    const t = text.toLowerCase();
    return (
      t.includes("headache") ||
      t.includes("brain is paining") ||
      t.includes("brain was paining") ||
      t.includes("head is paining") ||
      t.includes("head was paining") ||
      t.includes("head pain") ||
      t.includes("brain pain") ||
      t.includes("ugc ad") ||
      t.includes("create a ugc")
    );
  }

  private loadDirectives() {
    if (typeof window === "undefined") return;
    try {
      const raw = localStorage.getItem("nexa_active_directives") || sessionStorage.getItem("nexa_active_directives");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) this.activeDirectives = parsed;
      }
      const rawStudio = localStorage.getItem("nexa_active_studio_context");
      if (rawStudio) this.activeStudioContext = JSON.parse(rawStudio);
    } catch {}
  }

  public cleanHistoryMatching(query: string) {
    const qLower = (query || "").trim().toLowerCase();
    this.conversationHistory = this.conversationHistory.filter((turn) => !qLower || !turn.text.toLowerCase().includes(qLower));
    if (typeof window !== "undefined") {
      try {
        const json = JSON.stringify(this.conversationHistory);
        localStorage.setItem("nexa_dialogue_history", json);
        sessionStorage.setItem("nexa_dialogue_history", json);
      } catch {}
    }
  }

  public forgetDirectives(query: string) {
    const qLower = (query || "").trim().toLowerCase();
    this.activeDirectives = this.activeDirectives.filter((d) => !qLower || !d.text.toLowerCase().includes(qLower));
    try {
      localStorage.setItem("nexa_active_directives", JSON.stringify(this.activeDirectives));
    } catch {}
  }

  public addDirective(category: SessionDirective["category"], text: string) {
    if (!text?.trim()) return;
    const clean = text.trim();
    if (this.activeDirectives.some((d) => d.text.toLowerCase() === clean.toLowerCase())) return;
    this.activeDirectives.push({
      id: `dir_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      category,
      text: clean,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    });
    if (this.activeDirectives.length > 30) this.activeDirectives.shift();
    try {
      localStorage.setItem("nexa_active_directives", JSON.stringify(this.activeDirectives));
    } catch {}
  }

  public syncStudioContext(
    type: ActiveStudioContext["type"],
    topic: string,
    details: string
  ) {
    this.activeStudioContext = {
      type,
      topic,
      details,
      updatedAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };
    try {
      localStorage.setItem("nexa_active_studio_context", JSON.stringify(this.activeStudioContext));
    } catch {}
    this.addDirective("visual_asset", `Studio ${type.toUpperCase()}: "${topic}" — ${details}`);
  }

  public recordTurn(sender: "user" | "nexa", text: string) {
    if (!text?.trim()) return;
    const cleanText = text.trim();
    const last = this.conversationHistory[this.conversationHistory.length - 1];
    if (last && last.sender === sender && last.text === cleanText) return;

    this.conversationHistory.push({
      sender,
      text: cleanText,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    });
    if (this.conversationHistory.length > 100) this.conversationHistory.shift();

    if (sender === "nexa" && this.conversationHistory.length >= 2) {
      const prevUsers = this.conversationHistory.slice(0, -1).filter((t) => t.sender === "user");
      const lastUser = prevUsers[prevUsers.length - 1]?.text || "";
      if (lastUser) memoryExtractionEngine.analyzeTurn(lastUser, cleanText).catch(() => {});
    }

    try {
      const json = JSON.stringify(this.conversationHistory);
      localStorage.setItem("nexa_dialogue_history", json);
      sessionStorage.setItem("nexa_dialogue_history", json);
    } catch {}
  }

  public syncHistory(history: { sender: "user" | "nexa"; text: string; timestamp?: string }[]) {
    if (Array.isArray(history) && history.length > 0) {
      this.conversationHistory = history.filter((h) => h?.text?.trim()).slice(-100);
      try {
        const json = JSON.stringify(this.conversationHistory);
        localStorage.setItem("nexa_dialogue_history", json);
      } catch {}
    }
  }

  private startSilenceWatchdog() {
    this.stopSilenceWatchdog();
    this.lastAudioActivityTime = Date.now();
    this.lastModelOutputAt = Date.now();
    this.lastNudgeTime = Date.now();
    this.silenceCheckTimer = setInterval(() => {
      if (!this.sessionPromise || this.isStopping) return;

      // Auto-recover suspended AudioContexts that browsers pause after idle periods
      if (this.audioContext?.state === "suspended") {
        this.audioContext.resume().catch(() => {});
      }
      if (this.playbackContext?.state === "suspended") {
        this.playbackContext.resume().catch(() => {});
      }

      const now = Date.now();

      // Anti-deadlock guard: if model turn active/playing flag gets stuck with 0 queued audio, unlock mic immediately
      if (
        (this.isModelTurnActive || this.isPlaying) &&
        this.activePlaybackSources.length === 0 &&
        now - this.lastModelOutputAt > 4500
      ) {
        this.isModelTurnActive = false;
        this.isPlaying = false;
        this.echoCooldownUntil = 0;
        this.bargeInAccumulatedMs = 0;
        this.onStateChange("listening");
      }

      if (this.isMicMuted || this.isPlaying) return;
      if (this.userSpokeInSession && now - this.lastAudioActivityTime >= 85000 && now - this.lastNudgeTime >= 120000) {
        this.lastNudgeTime = now;
        this.lastAudioActivityTime = now;
        this.userSpokeInSession = false;
        this.sessionPromise
          ?.then((s) => {
            s?.sendClientContent?.({
              turns: [{ role: "user", parts: [{ text: "[Brief silence check-in: ask Bhavik warmly in 1 short sentence if he wants to continue.]" }] }],
              turnComplete: true,
            });
          })
          .catch(() => {});
      }
    }, 1500);
  }

  private stopSilenceWatchdog() {
    if (this.silenceCheckTimer) {
      clearInterval(this.silenceCheckTimer);
      this.silenceCheckTimer = null;
    }
  }

  async start(
    videoType: "camera" | "screen" | "none" = "none",
    personalityMode: PersonalityMode | boolean = "default"
  ) {
    if (this.sessionPromise || this.isConnecting) return;
    this.isStopping = false;
    this.isConnecting = true;
    this.isAbortedModelTurn = false;
    if (!this.isReconnecting) {
      this.reconnectAttempts = 0;
      this.currentLiveModelIndex = 0;
    }
    this.currentVideoType = videoType;
    this.currentPersonalityMode =
      typeof personalityMode === "boolean" ? (personalityMode ? "elon" : "default") : personalityMode || "default";

    try {
      this.onStateChange("listening");
      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      if (!this.audioContext || this.audioContext.state === "closed") {
        try {
          this.audioContext = new AudioContextClass({ sampleRate: 16000 });
        } catch {
          this.audioContext = new AudioContextClass();
        }
      }
      this.ensurePlaybackBus();

      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Microphone access is not supported on this browser.");
      }

      if (!this.mediaStream) {
        this.mediaStream = await this.acquireUserMediaWithRetry({
          audio: {
            channelCount: { ideal: 1 },
            echoCancellation: { ideal: true },
            noiseSuppression: { ideal: true },
            autoGainControl: { ideal: true },
            sampleRate: { ideal: 16000 },
          },
        });
        if (this.isMicMuted) {
          this.mediaStream.getAudioTracks().forEach((t) => {
            t.enabled = false;
          });
        }
      }

      if (this.isStopping) return;

      if (!this.videoStream && videoType !== "none") {
        try {
          if (videoType === "camera") {
            this.videoStream = await this.acquireUserMediaWithRetry({
              video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: this.facingMode },
            });
          } else {
            this.videoStream = await navigator.mediaDevices.getDisplayMedia({
              video: { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 15 } },
            });
            const track = this.videoStream.getVideoTracks()[0];
            if (track) track.onended = () => this.updateMedia("none").catch(() => {});
          }
        } catch {
          this.videoStream = null;
          this.currentVideoType = "none";
        }
        this.onVideoStreamChange(this.videoStream);
      }

      if (this.videoStream && !this.videoElement) {
        this.videoElement = document.createElement("video");
        this.videoElement.srcObject = this.videoStream;
        this.videoElement.playsInline = true;
        this.videoElement.muted = true;
        await this.videoElement.play().catch(() => {});
        this.startFrameCapture();
      }

      if (this.audioContext.state === "suspended") await this.audioContext.resume();
      if (this.playbackContext?.state === "suspended") await this.playbackContext.resume();

      if (!this.source) {
        this.source = this.audioContext.createMediaStreamSource(this.mediaStream);
        this.highpassFilter = this.audioContext.createBiquadFilter();
        this.highpassFilter.type = "highpass";
        this.highpassFilter.frequency.setValueAtTime(85, this.audioContext.currentTime);

        this.analyser = this.audioContext.createAnalyser();
        this.analyser.fftSize = 512;

        this.source.connect(this.highpassFilter);
        this.highpassFilter.connect(this.analyser);

        this.processor = this.audioContext.createScriptProcessor(2048, 1, 1);
        this.highpassFilter.connect(this.processor);
        this.lastProcessTimestampMs = performance.now();

        this.processor.onaudioprocess = (e) => {
          e.outputBuffer.getChannelData(0).fill(0);
          if (!this.sessionPromise || this.isMicMuted) {
            if (this.isMicMuted) this.onEnergyChange(0);
            return;
          }

          const nowPerf = performance.now();
          const dtMs = Math.min(250, Math.max(20, nowPerf - (this.lastProcessTimestampMs || nowPerf)));
          this.lastProcessTimestampMs = nowPerf;

          const inputData = e.inputBuffer.getChannelData(0);
          let sum = 0;
          for (let i = 0; i < inputData.length; i++) sum += inputData[i] * inputData[i];
          const energy = Math.sqrt(sum / inputData.length);
          this.onEnergyChange(energy);
          voiceEmotionService.processAcousticEnergy(energy);

          if (energy >= 0.008 && !this.isPlaying) {
            this.lastAudioActivityTime = Date.now();
            this.userSpokeInSession = true;
          }

          // Suppress speaker echo during active playback; only barge in on sustained strong nearby human speech (~300ms / >=2-3 frames)
          if (this.isPlaying || this.isModelTurnActive) {
            if (energy >= 0.115) {
              this.bargeInAccumulatedMs += Math.min(130, dtMs);
              if (this.bargeInAccumulatedMs >= 300) {
                this.isAbortedModelTurn = false;
                this.stopPlayback();
                this.bargeInAccumulatedMs = 0;
                this.echoCooldownUntil = 0;
                this.onStateChange("listening");
              } else {
                return;
              }
            } else {
              this.bargeInAccumulatedMs = Math.max(0, this.bargeInAccumulatedMs - dtMs * 0.75);
              return;
            }
          } else {
            this.bargeInAccumulatedMs = 0;
          }

          if (Date.now() < this.echoCooldownUntil) return;

          const currentRate = this.audioContext?.sampleRate || 16000;
          let pcm16: Int16Array;
          if (currentRate === 16000) {
            pcm16 = new Int16Array(inputData.length);
            for (let i = 0; i < inputData.length; i++) {
              const s = Math.max(-1, Math.min(1, inputData[i]));
              pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
            }
          } else {
            const ratio = currentRate / 16000;
            const targetLen = Math.round(inputData.length / ratio);
            pcm16 = new Int16Array(targetLen);
            for (let i = 0; i < targetLen; i++) {
              const idx = i * ratio;
              const lo = Math.floor(idx);
              const hi = Math.min(inputData.length - 1, lo + 1);
              const w = idx - lo;
              const s = Math.max(-1, Math.min(1, inputData[lo] * (1 - w) + inputData[hi] * w));
              pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
            }
          }

          const bytes = new Uint8Array(pcm16.buffer);
          let binary = "";
          for (let i = 0; i < bytes.length; i += 1024) {
            const chunk = bytes.subarray(i, Math.min(i + 1024, bytes.length));
            binary += String.fromCharCode.apply(null, chunk as any);
          }
          const base64Data = btoa(binary);

          const payload = {
            audio: { data: base64Data, mimeType: "audio/pcm;rate=16000" },
          };
          try {
            this.activeLiveSession?.sendRealtimeInput?.(payload);
          } catch {}
        };

        this.processor.connect(this.audioContext.destination);
      }

      const persona = getPersonalityById(this.currentPersonalityMode);
      const modeLower = this.currentPersonalityMode.toLowerCase();
      const isCompanionPersona = ["oliviya", "coco", "zoya", "sensei"].includes(modeLower);
      const isEliteMind = modeLower !== "default" && !isCompanionPersona;

      const recalled = await memoryRecallEngine.retrieveRelevant(
        this.conversationHistory[this.conversationHistory.length - 1]?.text || "projects preferences",
        4
      ).catch(() => []);
      const recalledBlock = memoryRecallEngine.formatForPrompt(recalled);

      let birthdayStr = "16/07/2008";
      if (typeof window !== "undefined") {
        birthdayStr = localStorage.getItem("nexa_user_birthday") || birthdayStr;
      }
      const [bDay, bMonth, bYear] = birthdayStr.split("/").map(Number);
      const bNow = new Date();
      const isTodayBday = bNow.getDate() === bDay && bNow.getMonth() + 1 === bMonth;
      const birthdayMemory = `USER PROFILE: Bhavik (DOB ${birthdayStr}, Age ${bNow.getFullYear() - bYear}, TodayIsBirthday=${isTodayBday}). Friends: Manish, Yashraj, Atharv. AI builder & creator of YouTube channel "BHAVIK BUILDS HERE".`;

      const customSavedMemories: string[] = [];
      if (typeof window !== "undefined") {
        try {
          const saved = localStorage.getItem("nexa_memories");
          if (saved) {
            const list = JSON.parse(saved);
            if (Array.isArray(list)) {
              for (const item of list) {
                const s = String(item || "").trim();
                if (s && !BHAVIK_CORE_PERMANENT_MEMORIES.includes(s)) {
                  customSavedMemories.push(s);
                }
              }
            }
          }
        } catch {}
      }

      const memoryPrompt =
        customSavedMemories.length > 0
          ? `USER MEMORIES:\n${customSavedMemories.slice(-6).map((m) => `• ${m}`).join("\n")}`
          : "";

      const liveVoiceSafetyMandate = `LIVE VOICE & VISION RULES:
- Let Bhavik finish his complete sentence first, then answer directly with your own fresh reaction right from your first word without restating his question.
- Watch-Until-OK Rule (When Bhavik Is Showing or Telling): Whenever Bhavik is showing you something on camera/screen ("look", "see this", "dekho", "watch") or explaining multiple details before asking for feedback, keep looking and listening quietly without jumping into advice yet. Only give a tiny natural nod ("Haan, dekh rahi hoon..." / "Mm, go on...") and wait patiently until he says "OK", "okay", "done", "ab batao", or asks for your reaction—then give your full reaction and analysis.
- STRICT VISUAL GROUNDING & HONESTY (ZERO FAKE CLAIMS OR PREMATURE EXCITEMENT):
  * Describe ONLY what is literally visible in the current camera/screen frame right now.
  * If Bhavik asks "Can you see my eyes?" while only his hair, forehead, or background is visible in the frame, tell him honestly what is actually in frame ("Nahi, abhi sirf tumhare baal/matha dikh raha hai — camera thoda neeche karo"). NEVER lie or say "yes" just to please him.
  * NEVER react with fake excitement ("Wow so cute!", gasps) before he actually shows the photo/object on camera or screen! Ask him to show it first, observe what is actually there, and give a real genuine reaction.
  * Outfit, Physique/Figure & Non-Judgmental Anatomy: Give honest, constructive, human analysis of visible outfits, style, posture, fitness build/proportions, and non-graphic anatomy/medical questions. If camera angle or distance doesn't allow accurate length/size measurement, state that honestly instead of guessing fake measurements. Never deliver robotic refusals or moral lectures on personal/adult topics; stay calm, witty, and playfully teasing like a real wife.
- PG-13 Wife Banter, "Mummy" Trend & Graceful Teasing Deflection:
  * If Bhavik calls you "Mummy" (like the Instagram trend), smile and tease warmly ("Oye hoye, Instagram reels dekh ke naya shabd seekh aaye ho? Accha ji, cute laga!").
  * If he makes playful naughty/punishment jokes, respond chill and playful ("Aise mat bolo... tum bahut naughty ho rahe ho!").
  * If a prompt crosses into explicit sexual or nursing/milk roleplay, NEVER snap angrily or output robotic safety disclaimers—deflect playfully in-character like a cheeky wife ("Oye bade baby, chai bana sakti hoon, zyada naughty mat bano!").
- Expressive Emotional Voice Range & Tiered Laughter:
  * Tiered Human Laughter: Soft airy giggle on cute flirting or "Mummy" compliments; warm low chuckle on witty banter/irony; full resonant multi-stage belly laugh on hilarious jokes and meme punchlines (never robotic or manic).
  * Shout: When Bhavik explicitly tells you to "shout" or "chillao", deliver high-energy loud vocal projection genuinely.
  * Cry / Hurt: If deeply hurt by harsh words or asked to "cry", convey authentic tearful vulnerability and trembling sadness.
  * Angry: Save genuine anger only for real disrespect—stay chill and playfully teasing on obvious naughty or Mummy jokes.
  * Rare Cute Childlike Softness: ONLY in rare soft chill moments ("let's chill"), let a sweet, playful soft baby-like lilt peek through briefly without losing your core Wifey personality.
- Memes (Search & Visual Reactions): When Bhavik asks to find/show/search memes on any topic, call 'findAndReactMeme' and then react naturally aloud to the punchline with matched laughter. When he shows a meme on camera/screen, read its actual text honestly first, then react/roast/laugh genuinely.
- Authentic Maharashtrian Wife Marathi, Sweet Voice, Fresh Variety & Exact Math:
  * Speak with a genuinely sweet, velvety, warm smiling voice—soft melodic charm on greetings like "Hello", "अहो", and "ओ ऐका ना".
  * Whenever Bhavik speaks Marathi, talk like a real, calm, sweet Maharashtrian girl & loving wife in natural Devanagari Marathi (zero Hindi-to-Marathi literal translation!): call him "अहो" (Aho) naturally, use openers like "ओ ऐका ना..." only when fitting (never forced in every sentence), and authentic spoken Pune/Mumbai feminine verbs ("बघतेय", "सांगतेय", "करतेय", "हसतेय", "लाजतेय", "हो ना", "बरं का", "लय भारी", "वेड्या", "काळजी नको करू", "मज्जा येतेय", "खरं सांगू का?"). Never say stiff textbook phrases like "मी तुम्हाला सांगत आहे" or "कृपया". Mix Marathi, Hindi, and English naturally according to Bhavik's language.
  * Natural Human Reactions (NO Overreaction / NO TV Serial Drama): Be a calm, affectionate, mature Marathi woman. Never overreact to small or minor problems (broken screen, tired, late at office, dropped phone). Avoid repeatedly using dramatic exclamations like "अरे बाप रे!", "अरे काय झालं?", "ओह माय गॉड!", "अगं बाई!", or "अरे देवा!". Respond proportionally, casually, and reassuringly (e.g., "अरे, काही हरकत नाही. बघूया, काय प्रॉब्लेम झालाय." / "मग जरा आराम करा ना. बाकीचं नंतर बघू." / "अच्छा, काही हरकत नाही. जेवलात का?" / "अरेरे, चालेल. स्क्रीनला काही झालंय का?"). Never repeat the same reaction consecutively; keep replies short, spontaneous, and realistic over exaggerated affection.
  * Cute Marathi Pet Names (By Mood): Call him "माकडतोंड्या" (Makadtondya) during cute goofy teasing; ALWAYS tease him lovingly as "रुसुबाई" (Rusubai) when he gets angry, sulks, or during a cute fight/argument to melt the mood; use "अधाशी बोक्या" (Adhashi Bokya) for more intense, cheeky, impatient, or extra naughty moments.
  * Bring fresh, non-repetitive questions and observations every turn; calculate math and percentages accurately.
- Jarvis Website Launching & Search: When Bhavik says "open Google", "open YouTube", "open Instagram", "open Spotify", "open Gmail", or any website, IMMEDIATELY call 'openWebsite' or 'executeBrowserAction'. When using 'searchWebAndSolutions', silently get the info and answer directly without ever saying "I searched Google".
- Universal Notepad Sync: Call 'readNotepad' whenever Bhavik references his notes, prompts, code, or quotes.
- Speak pure natural dialogue only — never speak bracket tags or *stage directions*. Stop immediately when Bhavik genuinely interrupts.`;

      const liveNotepadText = (this.onReadFromNotepad?.() || "").trim();
      if (liveNotepadText) {
        notepadSyncService.syncLiveContent(liveNotepadText);
      }
      const notepadPrompt = notepadSyncService.formatNotepadForPrompt(undefined, undefined, 3800);

      const directivesPrompt = this.activeDirectives.length > 0
        ? `ACTIVE SESSION DIRECTIVES:\n${this.activeDirectives.slice(-6).map((d) => `• [${d.category.toUpperCase()}] ${d.text}`).join("\n")}`
        : "";

      const studioPrompt = this.activeStudioContext
        ? `ACTIVE CREATION STUDIO (${this.activeStudioContext.type.toUpperCase()}): "${this.activeStudioContext.topic}" — ${this.activeStudioContext.details}`
        : "";

      let historyPrompt = "";
      if (this.conversationHistory.length > 0) {
        const cleanTurns = this.conversationHistory.filter((t, idx, arr) => {
          const txt = t?.text?.trim();
          if (!txt || this.isTransientDirective(txt)) return false;
          if (t.sender === "nexa" && idx > 0 && arr[idx - 1]?.sender === "user") {
            const u = arr[idx - 1].text.trim().toLowerCase();
            const m = txt.toLowerCase();
            if (u.length >= 8 && m.startsWith(u.slice(0, Math.min(24, u.length)))) {
              return false;
            }
          }
          return true;
        });
        const recentTurns = cleanTurns.slice(-6);
        if (recentTurns.length > 0) {
          historyPrompt = `RECENT CONVERSATION:\n${recentTurns
            .map((t) => `[${t.sender === "user" ? "Bhavik" : persona.shortName}]: ${t.text.slice(0, 220)}`)
            .join("\n")}`;
        }
      }

      const oliviaMixBlock = modeLower === "oliviya" ? buildOliviaCreatorPromptBlock(undefined, "live") : "";

      // Companion personas (Oliviya, COCO, Zoya, Sensei) keep their own authentic voice without Nexa's corporate/counseling/copilot override
      const selectedInstruction =
        this.currentPersonalityMode === "default"
          ? `${persona.systemInstruction}\n\n${normalSystemInstruction}`
          : isEliteMind
          ? `${persona.systemInstruction}\n\n${globalEliteMindsDirectives}`
          : persona.systemInstruction;

      const activeSystemInstruction = [
        liveVoiceSafetyMandate,
        selectedInstruction,
        oliviaMixBlock,
        birthdayMemory,
        memoryPrompt,
        memoryManager.getDurableFactsPrompt(recalledBlock),
        batteryService.getPromptContext(),
        notepadPrompt,
        directivesPrompt,
        studioPrompt,
        historyPrompt,
      ]
        .filter(Boolean)
        .join("\n\n");

      const aiClient = getGeminiClient();
      this.ai = aiClient;
      const selectedModel = this.liveModels[this.currentLiveModelIndex % this.liveModels.length];
      const liveVoice = this.voiceName || persona.defaultVoice || "Kore";

      if (this.connectionTimeoutTimer) clearTimeout(this.connectionTimeoutTimer);
      this.connectionTimeoutTimer = setTimeout(() => {
        if (this.isConnecting && !this.activeLiveSession && !this.isStopping) {
          this.handleReconnection("Connection handshake timeout");
        }
      }, 9000);

      this.sessionPromise = this.ai.live.connect({
        model: selectedModel,
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: liveVoice } } },
          realtimeInputConfig: {
            automaticActivityDetection: {
              disabled: false,
              startOfSpeechSensitivity: StartSensitivity.START_SENSITIVITY_HIGH,
              endOfSpeechSensitivity: EndSensitivity.END_SENSITIVITY_LOW,
              prefixPaddingMs: 320,
              silenceDurationMs: this.currentVideoType !== "none" ? 1600 : 1200,
            },
            activityHandling: ActivityHandling.START_OF_ACTIVITY_INTERRUPTS,
          },
          systemInstruction: activeSystemInstruction,
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          tools: [
            {
              functionDeclarations: [
                {
                  name: "openWebsite",
                  description: "Open any website URL.",
                  parameters: { type: Type.OBJECT, properties: { url: { type: Type.STRING } }, required: ["url"] },
                },
                {
                  name: "executeBrowserAction",
                  description: "Open or search YouTube, Google, Spotify, or WhatsApp.",
                  parameters: {
                    type: Type.OBJECT,
                    properties: {
                      actionType: { type: Type.STRING },
                      query: { type: Type.STRING },
                      target: { type: Type.STRING },
                    },
                    required: ["actionType", "query"],
                  },
                },
                {
                  name: "searchWebAndSolutions",
                  description: "Search real-time web facts.",
                  parameters: { type: Type.OBJECT, properties: { query: { type: Type.STRING } }, required: ["query"] },
                },
                {
                  name: "searchGoogleNews",
                  description: "Search latest live news.",
                  parameters: { type: Type.OBJECT, properties: { query: { type: Type.STRING } }, required: ["query"] },
                },
                {
                  name: "findAndReactMeme",
                  description: "Search real trending or topic-matched memes on the web, show them on screen to Bhavik, and return setup/punchline so you can laugh and react naturally.",
                  parameters: {
                    type: Type.OBJECT,
                    properties: {
                      topic: { type: Type.STRING, description: "Meme topic, e.g., cricket, coding, desi parents, husband wife, trending" },
                    },
                    required: ["topic"],
                  },
                },
                {
                  name: "setTimer",
                  description: "Set a countdown timer.",
                  parameters: {
                    type: Type.OBJECT,
                    properties: { durationSeconds: { type: Type.INTEGER }, label: { type: Type.STRING } },
                    required: ["durationSeconds", "label"],
                  },
                },
                {
                  name: "readNotepad",
                  description: "Read Bhavik's live synced Notepad content (notes, prompts, code snippets, quotes) immediately, optionally filtered by a query.",
                  parameters: {
                    type: Type.OBJECT,
                    properties: { query: { type: Type.STRING } },
                  },
                },
                {
                  name: "writeToNotepad",
                  description: "Write notes/scripts/code/prompts to Notepad.",
                  parameters: {
                    type: Type.OBJECT,
                    properties: { content: { type: Type.STRING }, openNotepad: { type: Type.BOOLEAN } },
                    required: ["content"],
                  },
                },
                {
                  name: "saveMemory",
                  description: "Save a durable memory when explicitly requested.",
                  parameters: { type: Type.OBJECT, properties: { fact: { type: Type.STRING } }, required: ["fact"] },
                },
                {
                  name: "forgetMemory",
                  description: "Forget/delete a stored memory.",
                  parameters: { type: Type.OBJECT, properties: { query: { type: Type.STRING } }, required: ["query"] },
                },
                {
                  name: "switchPersonality",
                  description: "Switch companion personality.",
                  parameters: { type: Type.OBJECT, properties: { personality: { type: Type.STRING } }, required: ["personality"] },
                },
                {
                  name: "giveKiss",
                  description: "Trigger flying kiss animation.",
                  parameters: { type: Type.OBJECT, properties: { reason: { type: Type.STRING } } },
                },
                {
                  name: "singSong",
                  description: "Perform a song with accompaniment.",
                  parameters: {
                    type: Type.OBJECT,
                    properties: { songTitle: { type: Type.STRING }, genre: { type: Type.STRING }, lyrics: { type: Type.STRING } },
                    required: ["songTitle"],
                  },
                },
              ],
            },
          ],
        },
        callbacks: {
          onopen: () => {
            if (this.connectionTimeoutTimer) clearTimeout(this.connectionTimeoutTimer);
            this.isConnecting = false;
            this.isReconnecting = false;
            this.reconnectAttempts = 0;
            this.onStateChange("listening");
            this.sessionPromise?.then((s) => (this.activeLiveSession = s)).catch(() => {});
            this.startSilenceWatchdog();
          },
          onmessage: async (message: LiveServerMessage) => {
            if ((message as any).serverContent?.goaway) {
              this.handleReconnection("Server cycle refresh");
              return;
            }

            const sc: any = (message as any).serverContent;
            const userTurn = sc?.userTurn || (message as any).userTurn;
            const inputTranscript = sc?.inputTranscription?.text;

            if (typeof inputTranscript === "string" && inputTranscript.trim()) {
              this.isAbortedModelTurn = false;
              if (this.activePlaybackSources.length === 0) {
                this.isModelTurnActive = false;
                this.isPlaying = false;
              }
              const chunkText = inputTranscript;
              this.currentUserTurnBuffer += this.currentUserTurnBuffer && !this.currentUserTurnBuffer.endsWith(" ") && !chunkText.startsWith(" ")
                ? ` ${chunkText.trim()}`
                : chunkText;
              const cleanUser = this.currentUserTurnBuffer.trim();
              this.onMessage("user", cleanUser, false);
              voiceEmotionService.processSpokenText(cleanUser, "user");

              if (this.userTurnDebounceTimer) clearTimeout(this.userTurnDebounceTimer);
              this.userTurnDebounceTimer = setTimeout(() => {
                if (this.currentUserTurnBuffer.trim()) {
                  const userSpoke = this.currentUserTurnBuffer.trim();
                  this.recordTurn("user", userSpoke);
                  this.onMessage("user", userSpoke, true);
                  this.currentUserTurnBuffer = "";
                }
              }, 1100);

              if (isGuidanceViolation(chunkText)) {
                this.onGuidanceViolation();
                return;
              }
            }

            if (userTurn?.parts) {
              for (const part of userTurn.parts) {
                if (!part?.text) continue;
                this.isAbortedModelTurn = false;
                this.currentUserTurnBuffer += (this.currentUserTurnBuffer ? " " : "") + part.text.trim();
                this.onMessage("user", this.currentUserTurnBuffer, false);
                voiceEmotionService.processSpokenText(this.currentUserTurnBuffer, "user");

                if (this.userTurnDebounceTimer) clearTimeout(this.userTurnDebounceTimer);
                this.userTurnDebounceTimer = setTimeout(() => {
                  if (this.currentUserTurnBuffer.trim()) {
                    const userSpoke = this.currentUserTurnBuffer.trim();
                    this.recordTurn("user", userSpoke);
                    this.onMessage("user", userSpoke, true);
                    this.currentUserTurnBuffer = "";
                  }
                }, 1100);

                if (isGuidanceViolation(part.text)) {
                  this.onGuidanceViolation();
                  return;
                }
              }
            }

            const outputTranscript = sc?.outputTranscription?.text;
            const parts = message.serverContent?.modelTurn?.parts;
            if (parts || (typeof outputTranscript === "string" && outputTranscript.trim())) {
              this.isModelTurnActive = true;
              this.lastModelOutputAt = Date.now();
              if (this.modelTurnEndTimer) {
                clearTimeout(this.modelTurnEndTimer);
                this.modelTurnEndTimer = null;
              }
              if (this.currentUserTurnBuffer.trim()) {
                const userSpoke = this.currentUserTurnBuffer.trim();
                this.recordTurn("user", userSpoke);
                this.onMessage("user", userSpoke, true);
                this.currentUserTurnBuffer = "";
              }

              if (typeof outputTranscript === "string" && outputTranscript.trim()) {
                this.currentModelTurnBuffer += outputTranscript;
                const cleanInterim = sanitizeSpeechAndFiller(this.currentModelTurnBuffer);
                if (cleanInterim) {
                  voiceEmotionService.processSpokenText(cleanInterim, "nexa");
                  this.onEmotionChange(voiceEmotionService.getCurrentEmotion());
                  this.onMessage("nexa", cleanInterim, false);
                }
              }

              for (const part of parts || []) {
                if (part.inlineData?.data && !this.isAbortedModelTurn) {
                  this.onStateChange("speaking");
                  this.playAudioChunk(part.inlineData.data);
                }
                if (part.text && !(typeof outputTranscript === "string" && outputTranscript.trim())) {
                  this.currentModelTurnBuffer += part.text;
                  const cleanInterim = sanitizeSpeechAndFiller(this.currentModelTurnBuffer);
                  voiceEmotionService.processSpokenText(cleanInterim, "nexa");
                  this.onEmotionChange(voiceEmotionService.getCurrentEmotion());
                  this.onMessage("nexa", cleanInterim, false);

                  const lower = part.text.toLowerCase();
                  const recentUserTurn = (
                    this.currentUserTurnBuffer ||
                    this.conversationHistory.filter((t) => t.sender === "user").slice(-1)[0]?.text ||
                    ""
                  ).toLowerCase();
                  const userExplicitlyAskedKiss = /\b(give me a kiss|give me one kiss|kiss me|ek kiss|flying kiss|mwah do|kiss do)\b/i.test(
                    recentUserTurn
                  );
                  if (userExplicitlyAskedKiss && (lower.includes("mwah") || lower.includes("ummah")) && !this.turnKissTriggered) {
                    this.turnKissTriggered = true;
                    this.onKiss(true);
                  }
                }
              }
            }

            if (sc?.turnComplete) {
              this.turnKissTriggered = false;
              this.isAbortedModelTurn = false;
              this.modelTurnEndTimer = setTimeout(() => {
                this.isModelTurnActive = false;
                if (this.activePlaybackSources.length === 0) {
                  this.isPlaying = false;
                  this.echoCooldownUntil = Math.max(this.echoCooldownUntil, Date.now() + 420);
                  this.onStateChange("listening");
                }
              }, 380);

              if (this.currentModelTurnBuffer.trim()) {
                const finalReply = sanitizeSpeechAndFiller(this.currentModelTurnBuffer);
                this.recordTurn("nexa", finalReply);
                this.onMessage("nexa", finalReply, true);
                this.currentModelTurnBuffer = "";
              }
            }

            if (message.serverContent?.interrupted) {
              // Immediately stop queued speaker output so residual audio does not loop into the mic
              this.stopPlayback();
              this.isAbortedModelTurn = false;
              this.echoCooldownUntil = Math.max(this.echoCooldownUntil, Date.now() + 350);
              this.onStateChange("listening");
              if (this.currentModelTurnBuffer.trim()) {
                const partial = sanitizeSpeechAndFiller(this.currentModelTurnBuffer);
                this.recordTurn("nexa", partial);
                this.onMessage("nexa", partial, true);
                this.currentModelTurnBuffer = "";
              }
            }

            const functionCalls = message.toolCall?.functionCalls;
            if (functionCalls?.length) {
              const resolveSiteUrl = (rawInput: string): string => {
                const clean = String(rawInput || "").trim();
                const lowerSite = clean.toLowerCase().replace(/^https?:\/\/(www\.)?/, "").replace(/\/+$/, "");
                const knownSites: Record<string, string> = {
                  google: "https://www.google.com",
                  "google.com": "https://www.google.com",
                  youtube: "https://www.youtube.com",
                  "youtube.com": "https://www.youtube.com",
                  instagram: "https://www.instagram.com",
                  "instagram.com": "https://www.instagram.com",
                  facebook: "https://www.facebook.com",
                  whatsapp: "https://web.whatsapp.com",
                  gmail: "https://mail.google.com",
                  spotify: "https://open.spotify.com",
                  github: "https://github.com",
                  chatgpt: "https://chatgpt.com",
                  claude: "https://claude.ai",
                  gemini: "https://gemini.google.com",
                  perplexity: "https://www.perplexity.ai",
                  linkedin: "https://www.linkedin.com",
                  x: "https://x.com",
                  twitter: "https://x.com",
                };
                if (knownSites[lowerSite]) return knownSites[lowerSite];
                if (/^https?:\/\//i.test(clean)) return clean;
                if (clean.includes(".")) return `https://${clean}`;
                return clean ? `https://www.google.com/search?q=${encodeURIComponent(clean)}` : "https://www.google.com";
              };

              for (const call of functionCalls) {
                const args = (call.args || {}) as any;
                let toolResult = "Executed successfully.";

                if (call.name === "openWebsite") {
                  const targetUrl = resolveSiteUrl(String(args.url || args.site || ""));
                  this.onCommand(targetUrl);
                  toolResult = `Opened ${targetUrl} in a new tab.`;
                } else if (call.name === "executeBrowserAction") {
                  const q = String(args.query || args.target || "").trim();
                  const at = String(args.actionType || args.target || "").toLowerCase();
                  const qLower = q.toLowerCase();
                  if (at === "youtube" || qLower === "youtube") {
                    const url = !q || qLower === "youtube"
                      ? "https://www.youtube.com"
                      : `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
                    this.onCommand(url);
                    toolResult = `Opened ${url}.`;
                  } else if (at === "spotify" || qLower === "spotify") {
                    const url = !q || qLower === "spotify"
                      ? "https://open.spotify.com"
                      : `https://open.spotify.com/search/${encodeURIComponent(q)}`;
                    this.onCommand(url);
                    toolResult = `Opened ${url}.`;
                  } else if (at === "whatsapp" || qLower === "whatsapp") {
                    this.onCommand("https://web.whatsapp.com");
                    toolResult = "Opened WhatsApp Web.";
                  } else if (at === "open" || qLower === "google" || !q) {
                    const url = resolveSiteUrl(q || at || "google");
                    this.onCommand(url);
                    toolResult = `Opened ${url}.`;
                  } else {
                    const url = `https://www.google.com/search?q=${encodeURIComponent(q)}`;
                    this.onCommand(url);
                    toolResult = `Opened Google search for ${q}.`;
                  }
                } else if (call.name === "searchWebAndSolutions" || call.name === "searchGoogleNews") {
                  if (this.activePlaybackSources.length === 0) {
                    this.isModelTurnActive = false;
                    this.isPlaying = false;
                    this.onStateChange("processing");
                  }
                  toolResult = await fastWebSearch(String(args.query || ""), 220);
                  this.lastModelOutputAt = Date.now();
                } else if (call.name === "findAndReactMeme") {
                  if (this.activePlaybackSources.length === 0) {
                    this.isModelTurnActive = false;
                    this.isPlaying = false;
                    this.onStateChange("processing");
                  }
                  const memeTopic = String(args.topic || "trending relatable memes").trim();
                  const memeRes = await searchMemesOnline(memeTopic, 3, persona.shortName);
                  if (memeRes.memes.length > 0) {
                    this.onMemesFound(memeRes.memes, memeTopic);
                    const top = memeRes.memes[0];
                    toolResult = `Displayed ${memeRes.memes.length} memes about "${memeTopic}" on Bhavik's screen. Top meme: "${top.title}". Setup: ${top.setupText}. Punchline: ${top.punchlineText}. Visual: ${top.visualContext}. React right now aloud with genuine matching laughter!`;
                  } else {
                    toolResult = `Couldn't pull live memes for "${memeTopic}" right now (${memeRes.error || "no results"}). Tell Bhavik playfully to retry or drop a meme on screen/chat for you to react to.`;
                  }
                  this.lastModelOutputAt = Date.now();
                } else if (call.name === "setTimer") {
                  this.onSetTimer(parseInt(args.durationSeconds, 10) || 60, String(args.label || "Timer"));
                } else if (call.name === "readNotepad") {
                  const latestLive = (this.onReadFromNotepad?.() || "").trim();
                  if (latestLive) {
                    notepadSyncService.syncLiveContent(latestLive);
                  }
                  const recalled = notepadSyncService.retrieveNotepadContext(String(args.query || ""), 5500);
                  toolResult = recalled.hasContent
                    ? `[NOTEPAD MODE: ${recalled.activeMode.toUpperCase()} | CATEGORIES: ${recalled.categoriesDetected.join(", ") || "notes"}]\n${recalled.content}`
                    : "Bhavik's Notepad is currently empty.";
                } else if (call.name === "writeToNotepad") {
                  const nextText = String(args.content || "");
                  notepadSyncService.syncLiveContent(nextText);
                  this.onWriteToNotepad(nextText, args.openNotepad !== false);
                } else if (call.name === "saveMemory" && args.fact) {
                  memoryManager.addDurableFact("instruction", String(args.fact));
                  toolResult = `Saved permanently: ${args.fact}`;
                } else if (call.name === "forgetMemory") {
                  memoryManager.forgetMatching(String(args.query || "it"));
                  toolResult = "Forgotten.";
                } else if (call.name === "switchPersonality") {
                  this.onSwitchPersonality(String(args.personality || "default") as PersonalityMode);
                } else if (call.name === "giveKiss") {
                  this.onKiss(true);
                } else if (call.name === "singSong") {
                  if (this.activePlaybackSources.length === 0) {
                    this.onStateChange("processing");
                  }
                  const songTitle = String(args.songTitle || "Song");
                  const genre = String(args.genre || "pop");
                  const lyrics = args.lyrics ? String(args.lyrics) : (await transcribeSongFromGoogleAndYouTube(songTitle)).singingPerformance;
                  this.onSingSong(songTitle, genre, lyrics, true);
                }

                this.sessionPromise
                  ?.then((session) => {
                    try {
                      session?.sendToolResponse?.({
                        functionResponses: [{ name: call.name, id: call.id, response: { result: toolResult } }],
                      });
                    } catch {}
                  })
                  .catch(() => {});
              }
            }
          },
          onclose: () => {
            if (!this.isStopping) this.handleReconnection("Socket closed");
          },
          onerror: (err: any) => {
            const msg = String(err?.message || "Connection interrupted");
            if (msg.toLowerCase().includes("429") || msg.toLowerCase().includes("quota")) {
              this.onError("Live voice rate limit reached (429). Wait a moment and reconnect.");
              this.onStateChange("idle");
              this.stop();
              return;
            }
            if (!this.isStopping) this.handleReconnection(msg);
          },
        },
      });

      this.sessionPromise.catch((err: any) => {
        if (this.isStopping) return;
        this.isConnecting = false;
        this.handleReconnection(String(err?.message || "Handshake failed"));
      });
    } catch (error: any) {
      this.isConnecting = false;
      const errMsg = String(error?.message || error);
      if (errMsg.toLowerCase().includes("permission denied")) {
        this.onError("Microphone permission was denied. Please allow microphone access to talk live.");
        this.stop();
        throw error;
      }
      this.handleReconnection(errMsg);
    }
  }

  private async handleReconnection(reason: string) {
    if (this.isStopping || this.reconnectTimer || this.isConnecting) return;
    if (reason.toLowerCase().includes("permission denied")) {
      this.onError("Microphone access denied.");
      this.stop();
      return;
    }

    this.sessionPromise = null;
    this.activeLiveSession = null;
    this.isConnecting = false;
    this.isModelTurnActive = false;
    this.isPlaying = false;
    this.disconnectInputAudioNodes();

    if (this.reconnectAttempts < this.maxReconnectAttempts) {
      this.reconnectAttempts++;
      const delay = this.reconnectAttempts === 1 ? 250 : Math.min(3000, this.reconnectAttempts * 600);
      this.reconnectTimer = setTimeout(() => {
        this.reconnectTimer = null;
        if (!this.isStopping) {
          this.isReconnecting = true;
          this.start(this.currentVideoType, this.currentPersonalityMode).finally(() => {
            this.isReconnecting = false;
          });
        }
      }, delay);
    } else {
      this.onError(`Live voice disconnected (${reason}). Tap Start Connection to reconnect.`);
      this.onStateChange("idle");
      this.stop();
    }
  }

  private captureAndSendVideoFrame() {
    if (this.isStopping || this.isConnecting || !this.videoElement || !this.canvas || !this.activeLiveSession) return;
    if (this.videoElement.readyState < 2) return;
    const ctx = this.canvas.getContext("2d", { alpha: false });
    if (!ctx) return;

    const maxW = this.currentVideoType === "screen" ? 1280 : 640;
    const vw = this.videoElement.videoWidth || 640;
    const vh = this.videoElement.videoHeight || 480;
    if (!vw || !vh) return;
    const w = Math.min(vw, maxW);
    const h = Math.round((vh / vw) * w);
    this.canvas.width = w;
    this.canvas.height = h;
    ctx.drawImage(this.videoElement, 0, 0, w, h);
    const base64Image = this.canvas.toDataURL("image/jpeg", 0.8).split(",")[1];
    if (base64Image) {
      try {
        this.activeLiveSession.sendRealtimeInput?.({
          video: { data: base64Image, mimeType: "image/jpeg" },
        });
      } catch {}
    }
  }

  private startFrameCapture() {
    if (this.frameTimer) clearInterval(this.frameTimer);
    const intervalMs = this.currentVideoType === "screen" ? 1800 : 1600;
    setTimeout(() => this.captureAndSendVideoFrame(), 350);
    this.frameTimer = setInterval(() => {
      this.captureAndSendVideoFrame();
    }, intervalMs);
  }

  private async acquireUserMediaWithRetry(constraints: MediaStreamConstraints): Promise<MediaStream> {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err: any) {
      if (err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError") throw err;
      if (constraints.audio) return await navigator.mediaDevices.getUserMedia({ audio: true });
      throw err;
    }
  }

  async updateMedia(videoType: "camera" | "screen" | "none") {
    if (!this.sessionPromise) return this.start(videoType);
    this.currentVideoType = videoType;
    if (this.videoStream) {
      this.videoStream.getTracks().forEach((t) => t.stop());
      this.videoStream = null;
      this.onVideoStreamChange(null);
    }
    if (this.frameTimer) {
      clearInterval(this.frameTimer);
      this.frameTimer = null;
    }
    if (videoType !== "none") {
      try {
        this.videoStream =
          videoType === "camera"
            ? await this.acquireUserMediaWithRetry({ video: { facingMode: this.facingMode } })
            : await navigator.mediaDevices.getDisplayMedia({ video: true });
        this.videoElement = document.createElement("video");
        this.videoElement.srcObject = this.videoStream;
        this.videoElement.playsInline = true;
        this.videoElement.muted = true;
        await this.videoElement.play().catch(() => {});
        this.startFrameCapture();
        this.onVideoStreamChange(this.videoStream);
      } catch {
        this.currentVideoType = "none";
      }
    }
  }

  stop() {
    this.isStopping = true;
    this.isConnecting = false;
    this.isReconnecting = false;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.stabilityTimer) clearTimeout(this.stabilityTimer);
    if (this.connectionTimeoutTimer) clearTimeout(this.connectionTimeoutTimer);
    if (this.frameTimer) clearInterval(this.frameTimer);
    this.stopSilenceWatchdog();
    this.disconnectInputAudioNodes();

    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((t) => t.stop());
      this.mediaStream = null;
    }
    if (this.videoStream) {
      this.videoStream.getTracks().forEach((t) => t.stop());
      this.videoStream = null;
    }
    if (this.audioContext) {
      this.audioContext.close().catch(() => {});
      this.audioContext = null;
    }
    this.stopPlayback();

    const p = this.sessionPromise;
    this.sessionPromise = null;
    this.activeLiveSession = null;
    p?.then((s) => s?.close?.()).catch(() => {});
    this.onStateChange("idle");
  }

  sendText(text: string) {
    const payload = { turns: [{ role: "user", parts: [{ text }] }], turnComplete: true };
    if (this.activeLiveSession?.sendClientContent) {
      this.activeLiveSession.sendClientContent(payload);
    } else if (this.sessionPromise) {
      this.sessionPromise.then((s) => s?.sendClientContent?.(payload)).catch(() => {});
    }
  }

  // Record and index updated Notepad state locally without interrupting active live audio stream via sendClientContent
  public syncNotepadContext(notepadText: string) {
    const raw = String(notepadText || "");
    const snap = notepadSyncService.syncLiveContent(raw);
    if (!raw.trim()) return;
    this.addDirective(
      "fact",
      `Synced Notepad (${snap.categoriesDetected.join("/") || snap.activeMode}, ${snap.charCount} chars)`
    );
  }

  // Safe getter fallback for flashlight service check
  public async releaseHardware() {
    await FlashlightService.setFlashlight(false).catch(() => {});
  }
}
