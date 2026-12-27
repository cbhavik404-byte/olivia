import { AvatarBlendshapeWeights, AvatarVocalEmotion, NexaMood } from "../types";

type VisemeCode = AvatarBlendshapeWeights["viseme"];

function inferVisemeFromTextWindow(spokenText: string, timeMs: number): VisemeCode {
  const clean = String(spokenText || "").replace(/[^a-zA-Z\s]/g, "").trim().toLowerCase();
  if (!clean) {
    const cycle: VisemeCode[] = ["AA", "O", "E", "M", "I", "AA", "U"];
    return cycle[Math.floor(timeMs / 120) % cycle.length];
  }
  // Sweep smoothly across characters in the active utterance window
  const charIdx = Math.floor(timeMs / 85) % clean.length;
  const ch = clean[charIdx] || "a";
  if ("a".includes(ch)) return "AA";
  if ("e".includes(ch)) return "E";
  if ("iy".includes(ch)) return "I";
  if ("o".includes(ch)) return "O";
  if ("uwq".includes(ch)) return "U";
  if ("bmp".includes(ch)) return "M";
  if ("fv".includes(ch)) return "F";
  if (ch === " ") return "sil";
  return Math.floor(timeMs / 100) % 2 === 0 ? "E" : "AA";
}

const VISEME_TARGETS: Record<VisemeCode, { jaw: number; wide: number; pucker: number; funnel: number }> = {
  sil: { jaw: 0.04, wide: 0.25, pucker: 0.05, funnel: 0.04 },
  AA: { jaw: 0.78, wide: 0.42, pucker: 0.08, funnel: 0.22 },
  E: { jaw: 0.44, wide: 0.78, pucker: 0.04, funnel: 0.1 },
  I: { jaw: 0.28, wide: 0.86, pucker: 0.02, funnel: 0.06 },
  O: { jaw: 0.62, wide: 0.14, pucker: 0.58, funnel: 0.74 },
  U: { jaw: 0.34, wide: 0.08, pucker: 0.88, funnel: 0.62 },
  M: { jaw: 0.03, wide: 0.32, pucker: 0.2, funnel: 0.02 },
  F: { jaw: 0.16, wide: 0.56, pucker: 0.12, funnel: 0.18 },
};

export function computeAvatarBlendshapes(params: {
  isSpeaking: boolean;
  isThinking: boolean;
  isListening: boolean;
  audioEnergy: number;
  spokenText: string;
  mood?: NexaMood;
  vocalEmotion?: AvatarVocalEmotion;
  timeMs: number;
}): AvatarBlendshapeWeights {
  const { isSpeaking, isThinking, isListening, audioEnergy, spokenText, mood, vocalEmotion, timeMs } = params;

  // Periodic natural blink (~every 3.4 seconds for ~140ms)
  const blinkPhase = timeMs % 3400;
  const eyeBlink = blinkPhase < 140 ? Math.sin((blinkPhase / 140) * Math.PI) : 0;

  const emotion = vocalEmotion && vocalEmotion !== "neutral" ? vocalEmotion : mood || "neutral";
  const isHappy = emotion === "happy" || emotion === "excited" || emotion === "playful" || emotion === "flattered";
  const isAngry = emotion === "angry" || emotion === "defensive";
  const isSad = emotion === "sad" || emotion === "crying";

  let mouthSmile = isHappy ? 0.78 : isAngry ? 0.08 : isSad ? 0.12 : 0.34;
  let browRaise = isHappy ? 0.46 : isListening ? 0.32 : isThinking ? 0.25 : 0.18;
  let browFurrow = isAngry ? 0.82 : isSad ? 0.55 : isThinking ? 0.38 : 0.05;

  if (!isSpeaking) {
    const subtleBreath = 0.03 + 0.02 * Math.sin(timeMs / 900);
    return {
      jawOpen: subtleBreath,
      mouthSmile,
      mouthPucker: 0.08,
      mouthFunnel: 0.04,
      mouthWide: isHappy ? 0.65 : 0.32,
      browRaise,
      browFurrow,
      eyeBlink,
      viseme: "sil",
    };
  }

  // Synthesize smooth speech energy if TTS energy isn't streaming live RMS samples
  const rawEnergy = Math.max(0, Math.min(1, audioEnergy));
  const syntheticSpeechPulse =
    0.32 +
    0.28 * Math.abs(Math.sin(timeMs / 105)) +
    0.18 * Math.abs(Math.sin(timeMs / 173));
  const effectiveEnergy = rawEnergy > 0.03 ? Math.min(1, rawEnergy * 1.45) : syntheticSpeechPulse;

  const viseme = inferVisemeFromTextWindow(spokenText, timeMs);
  const target = VISEME_TARGETS[viseme];

  const jawOpen = Math.min(0.95, Math.max(0.04, target.jaw * (0.45 + effectiveEnergy * 0.72)));
  const mouthWide = Math.min(1, target.wide * (0.7 + effectiveEnergy * 0.35));
  const mouthPucker = Math.min(1, target.pucker * (0.65 + effectiveEnergy * 0.4));
  const mouthFunnel = Math.min(1, target.funnel * (0.6 + effectiveEnergy * 0.45));

  if (isHappy) mouthSmile = Math.min(0.95, mouthSmile + effectiveEnergy * 0.15);
  if (isSpeaking) browRaise = Math.min(0.9, browRaise + effectiveEnergy * 0.24);

  return {
    jawOpen: Number(jawOpen.toFixed(3)),
    mouthSmile: Number(mouthSmile.toFixed(3)),
    mouthPucker: Number(mouthPucker.toFixed(3)),
    mouthFunnel: Number(mouthFunnel.toFixed(3)),
    mouthWide: Number(mouthWide.toFixed(3)),
    browRaise: Number(browRaise.toFixed(3)),
    browFurrow: Number(browFurrow.toFixed(3)),
    eyeBlink: Number(eyeBlink.toFixed(3)),
    viseme,
  };
}

export function lerpBlendshapes(
  prev: AvatarBlendshapeWeights,
  next: AvatarBlendshapeWeights,
  alpha: number = 0.36
): AvatarBlendshapeWeights {
  const mix = (a: number, b: number) => Number((a + (b - a) * alpha).toFixed(3));
  return {
    jawOpen: mix(prev.jawOpen, next.jawOpen),
    mouthSmile: mix(prev.mouthSmile, next.mouthSmile),
    mouthPucker: mix(prev.mouthPucker, next.mouthPucker),
    mouthFunnel: mix(prev.mouthFunnel, next.mouthFunnel),
    mouthWide: mix(prev.mouthWide, next.mouthWide),
    browRaise: mix(prev.browRaise, next.browRaise),
    browFurrow: mix(prev.browFurrow, next.browFurrow),
    eyeBlink: mix(prev.eyeBlink, next.eyeBlink),
    viseme: next.viseme,
  };
}
