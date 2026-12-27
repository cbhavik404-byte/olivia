import { AvatarVocalEmotion } from "../types";
import { detectVocalEmotionFromSegment } from "./voiceEmotionActingEngine";

export interface VoiceEmotionSnapshot {
  emotion: AvatarVocalEmotion;
  energy: number;
  updatedAt: number;
}

type Listener = (snapshot: VoiceEmotionSnapshot) => void;

class VoiceEmotionService {
  private current: VoiceEmotionSnapshot = {
    emotion: "neutral",
    energy: 0,
    updatedAt: Date.now(),
  };
  private listeners = new Set<Listener>();
  private resetTimer: any = null;

  public getCurrentEmotion(): AvatarVocalEmotion {
    return this.current.emotion;
  }

  public getSnapshot(): VoiceEmotionSnapshot {
    return { ...this.current };
  }

  public subscribe(cb: Listener): () => void {
    this.listeners.add(cb);
    cb({ ...this.current });
    return () => {
      this.listeners.delete(cb);
    };
  }

  private emit() {
    const snap = { ...this.current };
    for (const cb of this.listeners) {
      try {
        cb(snap);
      } catch {}
    }
  }

  public processAcousticEnergy(energy: number) {
    this.current.energy = energy;
    this.current.updatedAt = Date.now();
  }

  public processSpokenText(text: string, _sender: "user" | "nexa") {
    const detected = detectVocalEmotionFromSegment(text, undefined, "neutral");
    if (detected !== "neutral" || this.current.emotion !== "neutral") {
      this.current = {
        ...this.current,
        emotion: detected,
        updatedAt: Date.now(),
      };
      this.emit();

      if (this.resetTimer) clearTimeout(this.resetTimer);
      if (detected !== "neutral") {
        this.resetTimer = setTimeout(() => {
          this.current = {
            ...this.current,
            emotion: "neutral",
            updatedAt: Date.now(),
          };
          this.emit();
        }, 7000);
      }
    }
  }
}

export const voiceEmotionService = new VoiceEmotionService();
