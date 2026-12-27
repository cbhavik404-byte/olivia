export type AppState = "idle" | "listening" | "processing" | "speaking";

export type NexaMood =
  | "neutral"
  | "happy"
  | "sassy"
  | "dramatic"
  | "analytical"
  | "visionary"
  | "shy"
  | "angry"
  | "sad"
  | "crying"
  | "playful"
  | "excited"
  | "flattered"
  | "intimate"
  | "defensive";

export type AvatarVocalEmotion =
  | "neutral"
  | "crying"
  | "sad"
  | "angry"
  | "happy"
  | "excited"
  | "flattered"
  | "shy"
  | "intimate"
  | "playful"
  | "defensive"
  | "sassy"
  | "teasing"
  | "loving"
  | "shocked";

export type OliviaVoiceStyle =
  | "default"
  | "cute"
  | "naughty"
  | "playful"
  | "angry"
  | "crying"
  | "shy"
  | "whisper"
  | "serious"
  | "excited"
  | "romantic"
  | "kawaii";

export type KissAnimationType = "heart_burst" | "floating_lips" | "love_letter_swarm";

export type PersonalityMode =
  | "default"
  | "oliviya"
  | "coco"
  | "zoya"
  | "sensei"
  | "elon"
  | "jobs"
  | "altman"
  | "sundar"
  | "satya"
  | "gandhi"
  | "krishna"
  | "chanakya"
  | "ratan"
  | "kalam"
  | (string & {});

export interface Personality {
  id: PersonalityMode;
  name: string;
  shortName: string;
  title: string;
  subtitle: string;
  gender: "female" | "male" | "neutral";
  defaultVoice: string;
  avatarIcon: string;
  avatarLetter: string;
  badge: string;
  accentColor: string;
  themeColor: string;
  tagline: string;
  tags: string[];
  welcomeMessage: string;
  safetyRedirect?: string;
  systemInstruction: string;
  isCustom?: boolean;
}

export interface MemeResult {
  id: string;
  topic: string;
  title: string;
  setupText: string;
  punchlineText: string;
  visualContext: string;
  sourceName: string;
  sourceUrl: string;
  imageUrl?: string;
  suggestedReaction?: string;
  laughterTier?: "giggle" | "chuckle" | "warm" | "resonant";
  fetchedAt: number;
}

export interface ChatMessage {
  id: string;
  sender: "user" | "nexa";
  text: string;
  image?: string;
  meme?: MemeResult;
  memes?: MemeResult[];
  activeMemeIndex?: number;
  timestamp?: number;
  isFinal?: boolean;
}

export interface Habit {
  id: string;
  name: string;
  completedDays: string[];
}

export type SoundscapeType =
  | "off"
  | "rain"
  | "binaural"
  | "lofi"
  | "ocean"
  | "cafe"
  | "nature"
  | "whitenoise";

export type MemoryCategory =
  | "Identity"
  | "Preferences"
  | "Life"
  | "Active"
  | "Relationships"
  | "Milestones"
  | "Behaviors";

export type MemoryStatus = "Active" | "Planned" | "Completed" | "Archived";

export type VerificationStatus = "UserVerified" | "AIExtracted" | "Unverified";

export type MemorySource = "Manual" | "Automatic";

export type MemoryTier = "identity" | "project" | "temporary" | "long_term";

export type MemoryResolutionStatus = "active" | "resolved" | "superseded";

export type MemorySortOption =
  | "updated_desc"
  | "created_desc"
  | "created_asc"
  | "alphabetical"
  | "recall_count"
  | "confidence_desc"
  | "recalled_desc";

export interface NexaMemory {
  id: string;
  userId: string;
  title: string;
  content: string;
  category: MemoryCategory;
  tags: string[];
  source: MemorySource;
  status: MemoryStatus;
  verificationStatus: VerificationStatus;
  confidence: number;
  createdAt: string;
  updatedAt: string;
  lastRecalledAt: string | null;
  recallCount: number;
  relatedMemoryIds: string[];
  sourceConversationId: string | null;
  tier?: MemoryTier;
  resolutionStatus?: MemoryResolutionStatus;
  projectName?: string;
  personalityId?: string;
  embedding?: number[];
  embeddingModel?: string;
}

export interface MemoryExtractionResult {
  shouldSave?: boolean;
  action?: "SAVE" | "UPDATE" | "SKIP" | "ASK";
  existingMemoryId?: string;
  title?: string;
  content?: string;
  category?: MemoryCategory;
  tags?: string[];
  status?: MemoryStatus;
  confidence?: number;
  reason?: string;
  memories?: Array<{
    title: string;
    content: string;
    category: MemoryCategory;
    tags: string[];
    status: MemoryStatus;
    confidence: number;
    tier?: MemoryTier;
    projectName?: string;
  }>;
}

export interface MemorySettings {
  autoMemoryEnabled: boolean;
  notifyOnAutoSave: boolean;
  reviewBeforeSave: boolean;
  maxRecallItems: number;
}

export type OutreachStatus =
  | "draft"
  | "approved"
  | "sent"
  | "followup_needed"
  | "replied"
  | "interested"
  | "not_interested";

export interface LeadSearchCriteria {
  targetClientType: string;
  region: string;
  industry: string;
  companySize: string;
  offeringDescription: string;
  tone: "friendly" | "formal" | "value-led" | "direct" | (string & {});
  leadCount: number;
}

export interface LeadProspect {
  id: string;
  businessName: string;
  industry: string;
  countryOrRegion: string;
  companySize: string;
  website: string;
  contactEmail: string;
  contactPageUrl: string;
  linkedinUrl: string;
  instagramUrl: string;
  prospectScore: number;
  qualificationReason: string;
  emailSubject: string;
  emailBody: string;
  status: OutreachStatus;
  followUpBody?: string;
  followUpDate?: string;
  notes?: string;
  lastUpdated: string;
}

export type SlideLayout =
  | "hero"
  | "two-column"
  | "stats-grid"
  | "timeline"
  | "comparison"
  | "quote"
  | "chart-split"
  | (string & {});

export interface PPTSlide {
  slideNumber?: number;
  tag?: string;
  title: string;
  subtitle?: string;
  contextSummary?: string;
  layout?: SlideLayout;
  bullets: string[];
  speakerNotes?: string;
  metricCallout?: { value: string; label: string } | string;
  imagePrompt?: string;
  imageUrl?: string;
  imageCaption?: string;
  iconName?: string;
  visualHint?: string;
  visualDirection?: string;
  kpis?: Array<{ value: string; label: string; delta?: string; change?: string; color?: string }>;
  cards?: Array<{ icon?: string; heading: string; description: string; tag?: string }>;
  comparison?: {
    leftTitle?: string;
    leftPoints?: string[];
    rightTitle?: string;
    rightPoints?: string[];
    leftHeading?: string;
    leftItems?: string[];
    rightHeading?: string;
    rightItems?: string[];
  };
  timeline?: Array<{ step: string; title: string; desc: string; status?: string }>;
  quote?: { text: string; author?: string; role?: string };
}

export interface PPTDeck {
  title?: string;
  topic?: string;
  subtitle?: string;
  targetAudience?: string;
  overview?: string;
  theme: string;
  slides: PPTSlide[];
}

export interface ThumbnailConcept {
  id?: string;
  title?: string;
  overlayText?: string;
  textOverlay?: string;
  subTextOverlay?: string;
  badgeText?: string;
  archetype?: string;
  hook?: string;
  fomoAngle?: string;
  expressionType?: string;
  visualElementsSummary?: string;
  noFaceSwapDirective?: string;
  visualHierarchy?: string;
  compositionTip?: string;
  cognitiveTension?: string;
  prompt?: string;
  abVariantNote?: string;
  ctrPredictionScore?: number;
  colorPalette?: string[];
  composition?: string;
  mobileReadability?: string;
  subjectExpression?: string;
  visualHook?: string;
  backgroundScene?: string;
}

export interface DocumentDraft {
  type?: string;
  title: string;
  subtitle?: string;
  summary?: string;
  sections: {
    heading: string;
    content: string;
    bullets?: string[];
  }[];
}

export interface ProposalDraft {
  title?: string;
  clientName?: string;
  projectName?: string;
  executiveSummary: string;
  problemStatement?: string;
  proposedServices?: string[];
  deliverables: {
    item: string;
    description: string;
    timeline: string;
  }[];
  timelineWeeks?: string;
  investmentAmount?: string;
  paymentTerms?: string;
  nextSteps?: string[];
  pricingTiers?: {
    name: string;
    price: string;
    features: string[];
  }[];
}

export type StudyDifficulty = "easy" | "medium" | "hard";

export interface StudyQuestion {
  id?: string;
  questionNumber: number | string;
  question: string;
  visualIllustration?: string;
  explanation: string;
  answer?: string;
  keyFormulaOrConcept?: string;
  keyFormulas?: string[];
  commonMistakes?: string;
  examTip?: string;
  isMastered?: boolean;
  marks?: string;
  difficulty?: StudyDifficulty;
}

export interface StudyChatMessage {
  id: string;
  sender: "student" | "sensei";
  text: string;
  timestamp: number;
  visualSnippet?: string;
}

export interface StudyBoxState {
  subject: string;
  sourceTitle: string;
  sourceType?: string;
  overviewSummary?: string;
  syllabusBreakdown?: Array<{ topic: string; weightage?: string; importantTips?: string }>;
  difficultyLevel: StudyDifficulty;
  totalQuestions: number;
  currentQuestionIndex: number;
  questions: StudyQuestion[];
  blackboardNotes: string;
  studyChat: StudyChatMessage[];
  rawExtractedText?: string;
  lastUpdated?: string;
}

export type SupportedAiPlatform = "chatgpt" | "claude" | "gemini" | "grok" | "perplexity";

export const NEWS_CATEGORIES = [
  "India",
  "World",
  "Technology",
  "AI & Startups",
  "Business & Markets",
  "Science & Space",
  "Cybersecurity",
  "Politics & Policy",
  "Defense & Geopolitics",
  "Sports",
  "Entertainment & Culture",
  "Health & Environment",
  "Education & Careers",
] as const;

export type NewsCategory = (typeof NEWS_CATEGORIES)[number];

export interface NewsArticle {
  id: string;
  headline: string;
  summary: string;
  whyItMatters?: string;
  category: NewsCategory | string;
  confidenceStatus: "CONFIRMED" | "DEVELOPING" | "UNVERIFIED" | string;
  crossCheckCount: number;
  publishedAt: string;
  eventTime?: string;
  sourceLinks: {
    publisher?: string;
    url: string;
    title?: string;
  }[];
}

export type BriefingWindowType = "morning" | "evening" | "on_demand";

export interface CognitiveBriefing {
  id: string;
  windowType: BriefingWindowType;
  briefingDate: string;
  title: string;
  executiveSummary: string;
  priorities: string[];
  projectHighlights: string[];
  researchHighlights: string[];
  suggestedActions: string[];
  modelUsed?: string;
  dismissed?: boolean;
  createdAt: string;
}

export interface ResearchLoopFinding {
  id: string;
  loopId: string;
  loopTopic?: string;
  headline: string;
  synthesis: string;
  architectureTakeaways: string[];
  sources: { title: string; url: string }[];
  savedMemoryId?: string | null;
  createdAt: string;
}

export interface ResearchLoop {
  id: string;
  topic: string;
  objective?: string;
  intervalMinutes: number;
  autoArchiveToMemory: boolean;
  status: "active" | "paused" | "running" | "error";
  runCount: number;
  lastRunAt?: string | null;
  nextRunAt?: string | null;
  lastError?: string | null;
  createdAt: string;
  updatedAt: string;
  findings?: ResearchLoopFinding[];
}

export interface PersonalityKnowledgeEntry {
  id: string;
  personalityId: string;
  layer?: "knowledge_update" | "perspective";
  topic: string;
  summary: string;
  verificationStatus: "CONFIRMED" | "DEVELOPING" | "FALSE" | string;
  sourceDate?: string;
  publishedAt?: string;
  retrievedAt: string;
  sourceUrl?: string;
  sourceTitle?: string;
}

export interface KnowledgeUpdateLog {
  id: string;
  personalityId: string;
  status: string;
  message: string;
  itemsAdded: number;
  itemsUpdated: number;
  createdAt: string;
}

export interface ScreenWebsiteAnalysisReport {
  totalFramesCaptured: number;
  coverageDisclaimer: string;
  observedSections: string[];
  missingSections: string[];
  structureAndHierarchy: string;
  navigationAndUx: string;
  designConsistency: string;
  contentAndClarity: string;
  bugsOrIssues: string[];
  prioritizedImprovements: string[];
}

export interface AvatarBlendshapeWeights {
  jawOpen: number;
  mouthSmile: number;
  mouthPucker: number;
  mouthFunnel: number;
  mouthWide: number;
  browRaise: number;
  browFurrow: number;
  eyeBlink: number;
  viseme: "sil" | "AA" | "E" | "I" | "O" | "U" | "M" | "F";
}

export interface VocalEmotionData {
  emotion: AvatarVocalEmotion;
  confidence: number;
  intensity: number;
}
