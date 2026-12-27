import { AvatarVocalEmotion } from "../types";
import { sanitizeForTTSSpeech } from "../utils/textSanitizer";

export interface UniversalEmotionVoiceProfile {
  emotion: AvatarVocalEmotion;
  speechStyle: string;
  playbackSpeed: number;
  pitchFactor: number;
  useExpressiveModel: boolean;
}

export type LaughterTier = "none" | "giggle" | "chuckle" | "warm" | "resonant";

export interface HumorAnalysis {
  tier: LaughterTier;
  hasLaughterInResponse: boolean;
  hasPlayfulBanter: boolean;
  hasGenuineComedy: boolean;
  recommendedPitchLift: number;
  recommendedSpeed: number;
}

export interface ExpressiveSpeechSegment {
  text: string;
  ttsScript: string;
  emotion: AvatarVocalEmotion;
  speechStyle: string;
  playbackSpeed: number;
  pitchFactor: number;
  laughterTier: LaughterTier;
}

const UNIVERSAL_EMOTION_PROFILES: Record<AvatarVocalEmotion, UniversalEmotionVoiceProfile> = {
  crying: {
    emotion: "crying",
    speechStyle:
      "Actively crying female companion voice choked with raw tears and deep human heartbreak: trembling shaky vocal cords that quiver and crack softly on emotional words, damp vulnerable nasal sobbing resonance, hitched fragile breaths and soft crying pauses between broken phrases, slowing painfully with heavy sorrow so every single word drips with real crying emotion.",
    playbackSpeed: 0.87,
    pitchFactor: 0.96,
    useExpressiveModel: true,
  },
  sad: {
    emotion: "sad",
    speechStyle:
      "Deeply sad, hurt, and sorrowful companion voice on the verge of tears: quiet subdued warmth, heavy lingering sighs, vulnerable downward pitch inflection at the end of words, tender emotional ache with zero cheerfulness.",
    playbackSpeed: 0.91,
    pitchFactor: 0.94,
    useExpressiveModel: true,
  },
  angry: {
    emotion: "angry",
    speechStyle:
      "Genuinely furious, fiery, commanding female voice: sharp biting vocal projection, fast fierce clipped pacing, raised stern intensity on every stressed word, unfiltered exasperated authority.",
    playbackSpeed: 1.09,
    pitchFactor: 1.03,
    useExpressiveModel: true,
  },
  happy: {
    emotion: "happy",
    speechStyle:
      "Bright, radiant, genuinely smiling joyful female voice: warm upward melodic bounce on every word, sparkling cheerful energy, genuine natural warm human laughter (never nasal 'hee hee'), and sweet playful affection.",
    playbackSpeed: 1.06,
    pitchFactor: 1.05,
    useExpressiveModel: true,
  },
  excited: {
    emotion: "excited",
    speechStyle:
      "Thrilled, bubbly, high-energy excited voice bursting with enthusiasm: brisk animated tempo, soaring joyful pitch peaks, breathless celebratory brightness.",
    playbackSpeed: 1.1,
    pitchFactor: 1.06,
    useExpressiveModel: true,
  },
  flattered: {
    emotion: "flattered",
    speechStyle:
      "Warmly flattered, glowing, sweetly pleased voice with a fond bashful smile, gentle affectionate lilt, and radiant pleased warmth.",
    playbackSpeed: 1.01,
    pitchFactor: 1.04,
    useExpressiveModel: true,
  },
  shy: {
    emotion: "shy",
    speechStyle:
      "Shy, flustered, blushing soft voice: gentle airy breathy texture, sweet hesitant pauses, rising soft bashful pitch on embarrassed words.",
    playbackSpeed: 0.96,
    pitchFactor: 1.04,
    useExpressiveModel: true,
  },
  intimate: {
    emotion: "intimate",
    speechStyle:
      "Close-mic, velvety, intimate whispering companion voice: soft breathy closeness, unhurried tender cadence, lingering warm emotional pull.",
    playbackSpeed: 0.93,
    pitchFactor: 0.93,
    useExpressiveModel: true,
  },
  shocked: {
    emotion: "shocked",
    speechStyle:
      "Startled, wide-eyed shocked voice: sharp sudden intake breath, dramatic pitch jump on surprised words, tense breathless disbelief.",
    playbackSpeed: 1.06,
    pitchFactor: 1.06,
    useExpressiveModel: true,
  },
  playful: {
    emotion: "playful",
    speechStyle:
      "Sassy, witty, playfully teasing voice with effortless swagger: crisp comedic timing, knowing cheeky lilt, lively animated confidence.",
    playbackSpeed: 1.05,
    pitchFactor: 1.02,
    useExpressiveModel: true,
  },
  defensive: {
    emotion: "defensive",
    speechStyle:
      "Huffy, guarded, pouty defensive voice: sharp snappy attitude, tight emphatic phrasing, proud mock annoyance.",
    playbackSpeed: 1.05,
    pitchFactor: 1.02,
    useExpressiveModel: true,
  },
  neutral: {
    emotion: "neutral",
    speechStyle:
      "Natural, crisp, expressive conversational companion voice with clear human presence and warm rhythmic variety.",
    playbackSpeed: 1.0,
    pitchFactor: 1.0,
    useExpressiveModel: false,
  },
  sassy: {
    emotion: "sassy",
    speechStyle:
      "Crisp, confident, playful sassy female companion voice with sharp witty inflection and charismatic timing.",
    playbackSpeed: 1.06,
    pitchFactor: 1.02,
    useExpressiveModel: true,
  },
  teasing: {
    emotion: "teasing",
    speechStyle:
      "Cheeky, knowing, softly teasing companion voice with a playful smirk and light rhythmic bounce.",
    playbackSpeed: 1.04,
    pitchFactor: 1.03,
    useExpressiveModel: true,
  },
  loving: {
    emotion: "loving",
    speechStyle:
      "Warm, affectionate, soothing companion voice filled with genuine gentle care and fond intimacy.",
    playbackSpeed: 0.95,
    pitchFactor: 0.98,
    useExpressiveModel: true,
  },
};

export function getUniversalEmotionProfile(emotion: AvatarVocalEmotion): UniversalEmotionVoiceProfile {
  return UNIVERSAL_EMOTION_PROFILES[emotion] || UNIVERSAL_EMOTION_PROFILES.neutral;
}

/**
 * Humor Detection & Tiered Laughter Analyzer:
 * Inspects semantic markers, playful teasing, rhetorical irony, and comedic cues
 * across both user input and assistant text to choose organic chuckle vs warm vs multi-stage laughter.
 */
export function analyzeHumorAndLaughter(
  rawSegment: string,
  userPrompt?: string,
  emotion?: AvatarVocalEmotion
): HumorAnalysis {
  const text = (rawSegment || "").trim();
  const lower = text.toLowerCase();
  const userLower = (userPrompt || "").toLowerCase();

  // Never laugh during sorrowful, crying, or genuinely angry serious moments
  if (emotion === "crying" || emotion === "sad" || emotion === "angry") {
    return {
      tier: "none",
      hasLaughterInResponse: false,
      hasPlayfulBanter: false,
      hasGenuineComedy: false,
      recommendedPitchLift: 1.0,
      recommendedSpeed: 1.0,
    };
  }

  const resonantCue =
    /(?:😂|🤣){1,}/.test(text) ||
    /\b(?:hahaha+|bahaha+|bwahaha+|rofl|lmao|can't\s+stop\s+laughing|pet\s+dukh\s+gaya|has\s+has\s+ke|hilarious|dead\s+funny|mar\s+jaungi\s+has\s+ke|full\s+belly\s+laugh)\b/i.test(lower) ||
    /\*(?:[^*]*(?:bursts?\s+out\s+laughing|laughs?\s+hard|belly\s+laugh|uncontrollably)[^*]*)\*/i.test(text);

  const warmLaughCue =
    /(?:😄|😆|😁)/.test(text) ||
    /\b(?:haha+|so\s+funny|mazaa\s+aa\s+gaya|good\s+one|kya\s+joke|joke\s+accha|kya\s+meme|bawaal\s+meme)\b/i.test(lower) ||
    /\*(?:[^*]*(?:laughs?\b|chortles?|cracks?\s+up)[^*]*)\*/i.test(text);

  const softGiggleCue =
    /(?:🤭|🫣|😊|🙈|💕|❤️)/.test(text) ||
    /(?:लाजतेय|वेड्या|हसतेय|ओ ऐका ना|नका ना|अहो|माकडतोंड्या|रुसुबाई|अधाशी बोक्या)/.test(text) ||
    /\b(?:hehe+|ehehe+|giggle|teehee|aww|blush|sharma|mummy|naughty|shaitaan|besharam|pagle|aise\s+mat\s+bolo|kuch\s+bhi\s+bolte|makadtondya|maked\s+tond(?:a)?ya|rusubai|adhashi\s+bokya)\b/i.test(lower) ||
    /\*(?:[^*]*(?:giggles?|giggling|blushes?|shy\s+laugh)[^*]*)\*/i.test(text) ||
    /\b(?:mummy|mommy|cute|flirt|blush|naughty|giggle)\b/i.test(userLower);

  const subtleBanterCue =
    /(?:😉|😏|😌)/.test(text) ||
    /(?:मज्जा येतेय|खरं सांगू का|लय भारी|बरं का)/.test(text) ||
    /\*(?:[^*]*(?:chuckles?|smirks?|grins?|soft\s+laugh)[^*]*)\*/i.test(text) ||
    /\b(?:uff|oye\s+hero|seriously\?|acha\s+ji|haan\s+haan|pakde\s+gaye|kidding|tease|mazaak|ullu|ironic|plot\s+twist|meme)\b/i.test(lower) ||
    /\b(?:joke|funny|roast|tease|mazaak|chuckle|laugh|haso|hans|meme)\b/i.test(userLower);

  if (resonantCue) {
    return {
      tier: "resonant",
      hasLaughterInResponse: true,
      hasPlayfulBanter: true,
      hasGenuineComedy: true,
      recommendedPitchLift: 1.04,
      recommendedSpeed: 1.03,
    };
  }

  if (warmLaughCue) {
    return {
      tier: "warm",
      hasLaughterInResponse: true,
      hasPlayfulBanter: true,
      hasGenuineComedy: true,
      recommendedPitchLift: 1.02,
      recommendedSpeed: 1.01,
    };
  }

  if (softGiggleCue) {
    return {
      tier: "giggle",
      hasLaughterInResponse: true,
      hasPlayfulBanter: true,
      hasGenuineComedy: false,
      recommendedPitchLift: 1.03,
      recommendedSpeed: 1.01,
    };
  }

  if (subtleBanterCue) {
    return {
      tier: "chuckle",
      hasLaughterInResponse: false,
      hasPlayfulBanter: true,
      hasGenuineComedy: false,
      recommendedPitchLift: 1.01,
      recommendedSpeed: 1.0,
    };
  }

  return {
    tier: "none",
    hasLaughterInResponse: false,
    hasPlayfulBanter: false,
    hasGenuineComedy: false,
    recommendedPitchLift: 1.0,
    recommendedSpeed: 1.0,
  };
}

export function buildDynamicAudioModulationStyle(
  emotion: AvatarVocalEmotion,
  humor: HumorAnalysis,
  personalityId?: string,
  userPrompt?: string
): string {
  const base = getUniversalEmotionProfile(emotion).speechStyle;
  const userLower = (userPrompt || "").toLowerCase();
  const askedToShout = /\b(?:shout|chillao|zor\s+se\s+(?:bolo|chillao)|yell|scream)\b/i.test(userLower);
  if (askedToShout) {
    return "LOUD, full-throated, high-volume excited human shout with vivid bright projection, soaring energetic peaks, and crisp clarity—genuinely shouting enthusiastically, never quiet or timid.";
  }
  const askedChillCute = /\b(?:let'?s\s+chill|cute\s+baby|baby\s+voice|bachcha|chotu|chill\s+karte)\b/i.test(userLower);
  if (askedChillCute && emotion !== "angry" && emotion !== "crying" && emotion !== "sad") {
    return `${base} Add a rare, soft, playfully endearing childlike sweetness and delicate bubbly lilt while staying warmly conversational.`;
  }
  const isCozy = (personalityId || "").toLowerCase() === "coco";
  const isOliviya = (personalityId || "").toLowerCase() === "oliviya";
  const oliviyaSweetPrefix =
    isOliviya && emotion !== "angry" && emotion !== "crying" && emotion !== "sad" && emotion !== "defensive"
      ? "Sweet, calm, mature, velvety warm Indian woman voice having a genuine everyday conversation—soft natural smile and gentle melodic warmth without sounding theatrical, exaggerated, over-dramatic, nasal, or robotic. "
      : "";
  if (humor.tier === "resonant") {
    return `${oliviyaSweetPrefix}${base} Deliver a full, resonant, multi-stage human belly laugh: start with a crisp pre-laugh inhalation breath, burst into buoyant rising pitch waves with genuine warmth and subtle vocal fry, then taper naturally into breathless smiling speech (never manic or robotic).`;
  }
  if (humor.tier === "warm") {
    return `${oliviyaSweetPrefix}${base} Include an organic breathy intake and genuine rising-then-fading warm open laugh as a natural extension of the sentence, keeping crisp conversational timing.`;
  }
  if (humor.tier === "giggle") {
    return `${oliviyaSweetPrefix}${base} Blend a delicate, airy, playful soft giggle with a shy warm half-smile, gentle upward lilt, and silky breathy decay right into affectionate teasing words.`;
  }
  if (humor.tier === "chuckle") {
    return isCozy
      ? `${base} Soft, close-mic breathy amusement and delicate half-smile chuckle with calm natural decay.`
      : `${oliviyaSweetPrefix}${base} Warm, soft, knowing chuckle on witty or teasing phrasing with subtle natural pitch lift and relaxed trailing decay.`;
  }
  return `${oliviyaSweetPrefix}${base}`;
}

/**
 * Inspects explicit emotion tags, action cues, spoken phrases, and user prompts
 * to resolve the dominant vocal emotion of a clause or utterance.
 */
export function detectVocalEmotionFromSegment(
  rawSegment: string,
  userPrompt?: string,
  fallbackEmotion: AvatarVocalEmotion = "neutral"
): AvatarVocalEmotion {
  const text = (rawSegment || "").trim();
  const lower = text.toLowerCase();
  const userLower = (userPrompt || "").toLowerCase();

  // 0. Explicit model emotion / voice tags embedded in segment
  const voiceTag = text.match(/\[voice:\s*([a-z_]+)\]/i)?.[1]?.toLowerCase();
  if (voiceTag) {
    if (["crying", "cry", "sob", "sobbing", "tearful", "weeping"].includes(voiceTag)) return "crying";
    if (["sad", "hurt", "heartbroken", "grief"].includes(voiceTag)) return "sad";
    if (["angry", "furious", "scold", "mad"].includes(voiceTag)) return "angry";
    if (["happy", "cheerful", "joy"].includes(voiceTag)) return "happy";
    if (["excited", "thrilled", "hype"].includes(voiceTag)) return "excited";
    if (["shy", "blush", "flustered"].includes(voiceTag)) return "shy";
    if (["intimate", "whisper", "soft", "romantic"].includes(voiceTag)) return "intimate";
    if (["shocked", "surprised"].includes(voiceTag)) return "shocked";
    if (["teasing", "playful", "sassy"].includes(voiceTag)) return "playful";
    if (["tsundere", "defensive"].includes(voiceTag)) return "defensive";
  }

  if (/\[(CRYING|SOBBING|TEARFUL)\]/i.test(text)) return "crying";
  if (/\[(SAD|HEARTBROKEN)\]/i.test(text)) return "sad";
  if (/\[(ANGRY|FURIOUS)\]/i.test(text)) return "angry";
  if (/\[(HAPPY|JOYFUL)\]/i.test(text)) return "happy";
  if (/\[(EXCITED)\]/i.test(text)) return "excited";
  if (/\[(SHY|BLUSH)\]/i.test(text)) return "shy";
  if (/\[(FLATTERED)\]/i.test(text)) return "flattered";
  if (/\[(SASSY|DRAMATIC|PLAYFUL)\]/i.test(text)) return "playful";

  // 1. Crying / Sobbing / Deep Heartbroken Tears (HIGHEST PRIORITY)
  const hasCryingCueInText =
    /(?:😭|😢|😿|🥹|💔)/.test(text) ||
    /\*(?:[^*]*(?:cry|cries|crying|sob|sobs|sobbing|tears|tearful|sniffle|sniffling|chokes?\s+up|voice\s+breaks?|broken\s+voice|weeps?|weeping)[^*]*)\*/i.test(
      text
    ) ||
    /\b(?:crying|sobbing|sob|sniffle|tears|tearful|weeping|voice\s+is\s+(?:breaking|shaking|trembling)|choking\s+up|choked\s+up|can't\s+stop\s+crying|dil\s+toot|aansu|aansoo|ro\s+rahi\s+hoon|rona\s+aa\s+raha|rula\s+diya|rula\s+doge|tut\s+gayi|bura\s+lag\s+raha|heartbroken)\b/i.test(
      lower
    );

  const userAskedForCrying =
    /\b(?:cry|crying|sob|sobbing|weep|tears|cry\s+for\s+me|crying\s+voice|crying\s+tone|rona|ro\s+kar|rote\s+hue|sad\s+crying)\b/i.test(
      userLower
    ) && !/\b(?:don't|do not|mat|stop)\s+cry/i.test(userLower);

  if (hasCryingCueInText || (userAskedForCrying && !/\b(happy|laugh|angry|smile|joke)\b/i.test(lower))) {
    return "crying";
  }

  // 1B. Explicit Shout Trigger
  const userAskedToShout =
    /\b(?:shout|chillao|zor\s+se\s+(?:bolo|chillao)|yell|scream)\b/i.test(userLower) &&
    !/\b(?:don't|do not|mat|stop)\s+(?:shout|yell|scream)/i.test(userLower);
  if (userAskedToShout && !/\b(cry|crying|sad|sob)\b/i.test(lower)) {
    return "excited";
  }

  // 2. Fiery Anger (Skip if obviously playful/teasing naughty banter or Mummy trend compliment)
  const isPlayfulTeasing =
    /(?:😂|🤣|😉|😏|🤭|🙈)/.test(text) ||
    /(?:माकडतोंड्या|रुसुबाई|अधाशी बोक्या)/.test(text) ||
    /\b(?:naughty|mazaak|kidding|punishment|phatke|chhed|shaitaan|aise mat bolo|mummy|mommy|instagram|trend|milk|baby|makadtondya|rusubai|adhashi bokya)\b/i.test(lower);
  if (
    !isPlayfulTeasing &&
    (/\*(?:[^*]*(?:angrily|furious|glares|snaps|yells|scolds|slams|narrows\s+her\s+eyes)[^*]*)\*/i.test(text) ||
      /\b(dimag kharab|dimaag kharab|dimaag bech|dimag ghaas|kya bakwas|bewakoof|akal thikane|stop talking nonsense|are you serious right now|pagal ho gaye|pagal hai kya|kaan ke neeche|how stupid|so stupid|utterly dumb|listen to yourself|band karo yeh bakwas|bakwas band|gussa aa raha|infuriating)\b/i.test(
        lower
      ))
  ) {
    return "angry";
  }

  // 3. Sad / Hurt / Heavy Vulnerability
  if (
    /\*(?:[^*]*(?:sadly|heavy\s+sigh|softens\s+her\s+voice|looks\s+down|hurts|sighs\s+softly)[^*]*)\*/i.test(text) ||
    /\b(so sorry|hurts so much|breaks my heart|deeply sad|feeling so low|udaas|dukh|akela|lonely|heartache|painful|miss you so much|i'm here for you|baith mere paas)\b/i.test(
      lower
    )
  ) {
    return "sad";
  }

  // 4. Shocked / Dramatic Surprise
  if (
    /\*(?:[^*]*(?:gasp|gasps|wide-eyed|shocked|jumps\s+back)[^*]*)\*/i.test(text) ||
    /\b(nani\b|what the|no way|omg|oh my god|unbelievable|shocked|plot twist|kya baat kar rahe)\b/i.test(lower) ||
    lower.includes("?!")
  ) {
    return "shocked";
  }

  // 5. Shy / Flustered
  if (
    /\*(?:[^*]*(?:blush|blushes|hides\s+face|looks\s+away|shy|flustered)[^*]*)\*/i.test(text) ||
    /(?:लाजतेय|नका ना असं करू|असं नका बोलू)/.test(text) ||
    /\b(making me shy|blushing|sharma|flattered|aisa mat bolo|staring like that)\b/i.test(lower)
  ) {
    return "shy";
  }

  // 6. Intimate / Whispering Warmth
  if (
    /\*(?:[^*]*(?:whisper|whispers|leans\s+close|softly\s+murmurs|kisses)[^*]*)\*/i.test(text) ||
    /(?:ओ ऐका ना|अहो ऐकताय का|सांगते ना|माझ्याजवळ)/.test(text) ||
    /\b(jaan|jaanu|late night|sirf mere|mere paas|whisper|close your eyes|mwah)\b/i.test(lower)
  ) {
    return "intimate";
  }

  // 7. Excited / Celebratory
  if (
    /\*(?:[^*]*(?:jumps\s+excitedly|sparkles|cheers)[^*]*)\*/i.test(text) ||
    /\b(yay+|woohoo|let's go|congrats|mubarak|jackpot|nailed it|crushed it|incredible|unbelievable win)\b/i.test(
      lower
    ) ||
    (text.match(/!/g)?.length || 0) >= 3
  ) {
    return "excited";
  }

  // 8. Happy / Radiant Joy / Cute Meow
  if (
    /(?:😂|🤣|😄|🥳|✨|💖)/.test(text) ||
    /\*(?:[^*]*(?:smiles\s+brightly|giggles|laughs|chuckles|beaming|happy|purrs)[^*]*)\*/i.test(text) ||
    /\b(meow+|nyaa+|haha|hehe|so happy|khush|amazing|awesome|wonderful|love that|proud of you|great news|mazaa aa gaya)\b/i.test(
      lower
    )
  ) {
    return "happy";
  }

  // 9. Defensive / Tsundere
  if (
    /\*(?:[^*]*(?:pouts|hmph|crosses\s+arms|hands\s+on\s+her\s+hips)[^*]*)\*/i.test(text) ||
    /\b(hmph|mouu|baka|nakhre|besharam|manao|baat mat karo)\b/i.test(lower)
  ) {
    return "defensive";
  }

  // 10. Playful / Cheeky Teasing
  if (
    /\*(?:[^*]*(?:smirks|winks|grins|teases|mischievously)[^*]*)\*/i.test(text) ||
    /\b(uff|oye hero|drama|pagle|ullu|tease|mazaak|kidding|pakde gaye)\b/i.test(lower)
  ) {
    return "playful";
  }

  return fallbackEmotion;
}

/**
 * Formats a clean spoken script for gemini-3.8-flash-tts tailored to the target emotion:
 * - Never leaves literal *action* or [tag] strings to be spoken out loud.
 * - For crying: transforms sob/cry cues into hitched <breath> + trembling ellipsis breaks (...)
 *   so words waver, pause, and break like genuine crying!
 */
export function formatEmotionExpressiveScript(
  rawText: string,
  emotion: AvatarVocalEmotion,
  userPrompt?: string
): string {
  const original = (rawText || "").trim();
  if (!original) return "";

  const humor = analyzeHumorAndLaughter(original, userPrompt, emotion);
  const preserveEllipses =
    emotion === "crying" ||
    emotion === "sad" ||
    emotion === "shy" ||
    emotion === "intimate" ||
    humor.tier !== "none";
  let script = sanitizeForTTSSpeech(original, { preserveEllipses });

  // Strip emojis after inspecting them so TTS never speaks emoji names aloud
  script = script
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, " ")
    .replace(/<(?:cry|sob|crying|sobbing)>/gi, " ")
    .replace(/\s{2,}/g, " ")
    .trim();

  if (!script) return "";

  if (emotion === "crying") {
    // Inject authentic crying prosody: hitched breath intakes & soft trembling word hesitations
    const hadSobCue =
      /(?:😭|😢|💔)/.test(original) ||
      /\*(?:[^*]*(?:cry|cries|crying|sob|sobs|sobbing|sniffle|tears|chokes)[^*]*)\*/i.test(original);

    script = script
      .replace(/^([A-Za-z\u0900-\u097F']{1,12}),\s+/i, "$1... ")
      .replace(/\b(Bhavik|Please|Sorry|Why|Wait|Nahi|Mat|Mera|Mujhe|I\s+just|I\s+can't|Dil)\b(?![.,!?…])/i, "$1...")
      .replace(/\s*[—–-]+\s*/g, "... ");

    if (hadSobCue || !script.includes("<breath>")) {
      script = `<breath> ${script}`;
    }
    return script.replace(/\s{2,}/g, " ").trim();
  }

  if (emotion === "sad") {
    if (!script.includes("<breath>") && /^(hmm|bhavik|hey|sorry|i\b|sach|suno)/i.test(script)) {
      script = `<breath> ${script}`;
    }
    return script.replace(/\s{2,}/g, " ").trim();
  }

  if (humor.tier !== "none" || emotion === "happy" || emotion === "excited" || emotion === "playful") {
    const spelledLaughPattern =
      /\b(?:h+e+e*\s+h+e+e*|h+e+\s+h+e+|e+h+e+h+e*|h+e+h+e+(?:h+e+)*|h+i+h+i+(?:h+i+)*|t+e+e+h+e+e+|a?ha(?:ha)+|hahaha+|bahaha+|bwahaha+)\b[!,.\s]*/gi;
    const hadLaughAction = /\*(?:[^*]*(?:giggle|laugh|chuckle|snicker|chortle)[^*]*)\*/i.test(original);
    const hasLaughCue = /(?:😂|🤣|😄|😆|🤭|🙈)/.test(original) || spelledLaughPattern.test(script) || hadLaughAction;

    if (hasLaughCue) {
      // Natural acoustic integration tuned by laughter tier
      const replacementBurst =
        humor.tier === "resonant"
          ? "<breath> <laugh>... <laugh> "
          : humor.tier === "giggle"
          ? "<breath> <laugh> "
          : "<breath> <laugh> ";
      script = script.replace(spelledLaughPattern, replacementBurst);
      script = script.replace(/(?:<laugh>\s*){3,}/gi, "<laugh> <laugh> ");
      if (humor.tier !== "resonant") {
        script = script.replace(/(?:<laugh>\s*){2,}/gi, "<laugh> ");
      }
      script = script.replace(/(?:<breath>\s*){2,}/gi, "<breath> ");
      if (!script.includes("<laugh>")) {
        if (humor.tier === "chuckle") {
          script = `<breath> ${script}`;
        } else if (humor.tier === "giggle") {
          script = `<breath> <laugh> ${script}`;
        } else {
          script = `${script}... <breath> <laugh>`;
        }
      }
    } else if ((humor.tier === "chuckle" || humor.tier === "giggle") && !script.includes("<breath>")) {
      script = `<breath> ${script}`;
    }

    script = script.replace(/\bmeo+w+\b/gi, "Meow");
    return script.replace(/\s{2,}/g, " ").trim();
  }

  if (emotion === "shocked") {
    if (/\b(nani|eh\?!|what|wait|omg|kya)\b/i.test(script) && !script.includes("<gasp>")) {
      script = script.replace(/\b(nani|eh\?!|what|wait|omg|kya)\b/i, "<gasp> $1");
    }
    return script.replace(/\s{2,}/g, " ").trim();
  }

  if (emotion === "shy" || emotion === "intimate") {
    if (!script.includes("<breath>")) {
      script = `<breath> ${script}`;
    }
    return script.replace(/\s{2,}/g, " ").trim();
  }

  return script.replace(/\s{2,}/g, " ").trim();
}

/**
 * Splits a multi-sentence reply into emotion-coherent segments.
 * If all sentences share one emotion, returns 1 single segment (zero extra latency).
 * If emotions shift mid-reply (e.g. crying -> happy -> angry), returns sequential segments
 * so each part renders with its own distinct voice profile, speed, pitch, and acoustic timbre.
 */
export function segmentExpressiveSpeech(
  rawText: string,
  userPrompt?: string,
  basePitchMultiplier: number = 1.0,
  baseSpeedMultiplier: number = 1.0,
  personalityId?: string
): ExpressiveSpeechSegment[] {
  const cleanedRaw = (rawText || "").trim();
  if (!cleanedRaw) return [];

  // Split by sentence-ending punctuation while keeping delimiters attached
  const rawSentences = cleanedRaw
    .split(/(?<=[.!?।]+|\n+)\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (rawSentences.length <= 1) {
    const emotion = detectVocalEmotionFromSegment(cleanedRaw, userPrompt, "neutral");
    const prof = getUniversalEmotionProfile(emotion);
    const humor = analyzeHumorAndLaughter(cleanedRaw, userPrompt, emotion);
    const ttsScript = formatEmotionExpressiveScript(cleanedRaw, emotion, userPrompt);
    if (!ttsScript) return [];
    return [
      {
        text: cleanedRaw,
        ttsScript,
        emotion,
        speechStyle: buildDynamicAudioModulationStyle(emotion, humor, personalityId, userPrompt),
        playbackSpeed: Number((prof.playbackSpeed * humor.recommendedSpeed * baseSpeedMultiplier).toFixed(3)),
        pitchFactor: Number((prof.pitchFactor * humor.recommendedPitchLift * basePitchMultiplier).toFixed(3)),
        laughterTier: humor.tier,
      },
    ];
  }

  // Classify each sentence, merging adjacent sentences that share the same emotion & laughter tier
  const grouped: Array<{ emotion: AvatarVocalEmotion; humor: HumorAnalysis; raw: string }> = [];
  let rollingEmotion: AvatarVocalEmotion = detectVocalEmotionFromSegment(rawSentences[0], userPrompt, "neutral");

  for (const sent of rawSentences) {
    const segEmotion = detectVocalEmotionFromSegment(sent, undefined, rollingEmotion);
    rollingEmotion = segEmotion;
    const segHumor = analyzeHumorAndLaughter(sent, userPrompt, segEmotion);
    const prev = grouped[grouped.length - 1];
    if (prev && prev.emotion === segEmotion && prev.humor.tier === segHumor.tier) {
      prev.raw = `${prev.raw} ${sent}`.trim();
    } else {
      grouped.push({ emotion: segEmotion, humor: segHumor, raw: sent });
    }
  }

  // Cap at 4 segments so playback remains responsive even on long multi-emotion stories
  while (grouped.length > 4) {
    const last = grouped.pop()!;
    grouped[grouped.length - 1].raw = `${grouped[grouped.length - 1].raw} ${last.raw}`.trim();
  }

  const segments: ExpressiveSpeechSegment[] = [];
  for (const item of grouped) {
    const prof = getUniversalEmotionProfile(item.emotion);
    const ttsScript = formatEmotionExpressiveScript(item.raw, item.emotion, userPrompt);
    if (!ttsScript) continue;
    segments.push({
      text: item.raw,
      ttsScript,
      emotion: item.emotion,
      speechStyle: buildDynamicAudioModulationStyle(item.emotion, item.humor, personalityId, userPrompt),
      playbackSpeed: Number((prof.playbackSpeed * item.humor.recommendedSpeed * baseSpeedMultiplier).toFixed(3)),
      pitchFactor: Number((prof.pitchFactor * item.humor.recommendedPitchLift * basePitchMultiplier).toFixed(3)),
      laughterTier: item.humor.tier,
    });
  }

  return segments;
}
