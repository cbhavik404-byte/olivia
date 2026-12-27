import { ScreenWebsiteAnalysisReport } from "../types";
import { apiFetch } from "./accessService";

export interface ObservedFrame {
  index: number;
  timestamp: string;
  label: string;
  imageDataUrl: string;
}

type Listener = () => void;

class ContinuousScreenObserver {
  private isObserving = false;
  private frames: ObservedFrame[] = [];
  private listeners = new Set<Listener>();
  private captureTimer: any = null;
  private videoEl: HTMLVideoElement | null = null;
  private canvasEl: HTMLCanvasElement | null = null;

  public subscribe(cb: Listener): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  private emit() {
    for (const cb of this.listeners) {
      try {
        cb();
      } catch {}
    }
  }

  public getSessionMeta() {
    return {
      isObserving: this.isObserving,
      frameCount: this.frames.length,
      frames: [...this.frames],
    };
  }

  public startObserving(stream: MediaStream): void {
    this.stopObserving(false);
    if (typeof document === "undefined") return;
    this.isObserving = true;

    this.videoEl = document.createElement("video");
    this.videoEl.srcObject = stream;
    this.videoEl.muted = true;
    this.videoEl.playsInline = true;
    this.videoEl.play().catch(() => {});

    this.canvasEl = document.createElement("canvas");
    setTimeout(() => this.captureFrame("Initial View"), 600);
    this.captureTimer = setInterval(() => {
      this.captureFrame(`Section ${this.frames.length + 1}`);
    }, 3500);
    this.emit();
  }

  private captureFrame(label: string) {
    if (!this.isObserving || !this.videoEl || !this.canvasEl) return;
    const vw = this.videoEl.videoWidth;
    const vh = this.videoEl.videoHeight;
    if (!vw || !vh) return;

    const maxW = 1280;
    const scale = Math.min(1, maxW / vw);
    this.canvasEl.width = Math.round(vw * scale);
    this.canvasEl.height = Math.round(vh * scale);
    const ctx = this.canvasEl.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(this.videoEl, 0, 0, this.canvasEl.width, this.canvasEl.height);
    const dataUrl = this.canvasEl.toDataURL("image/jpeg", 0.8);
    if (!dataUrl || dataUrl.length < 200) return;

    const nextFrame: ObservedFrame = {
      index: this.frames.length + 1,
      timestamp: new Date().toLocaleTimeString(),
      label,
      imageDataUrl: dataUrl,
    };
    this.frames = [...this.frames.slice(-11), nextFrame];
    this.emit();
  }

  public captureManualSnapshot(label?: string): void {
    this.captureFrame(label || `Snapshot ${this.frames.length + 1}`);
  }

  public clearSnapshots(): void {
    this.frames = [];
    this.emit();
  }

  public stopObserving(clearFrames: boolean = false): void {
    this.isObserving = false;
    if (this.captureTimer) {
      clearInterval(this.captureTimer);
      this.captureTimer = null;
    }
    if (this.videoEl) {
      try {
        this.videoEl.pause();
        this.videoEl.srcObject = null;
      } catch {}
      this.videoEl = null;
    }
    if (clearFrames) {
      this.frames = [];
    }
    this.emit();
  }

  public async analyzeObservedWebsite(userFocus?: string): Promise<ScreenWebsiteAnalysisReport> {
    if (this.frames.length === 0) {
      throw new Error("No screen snapshots captured yet. Start screen share first.");
    }
    const res = await apiFetch("/api/vision/analyze-website", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        frames: this.frames,
        userFocus: userFocus || "Full website hierarchy, UX clarity, visual bugs, and priorities",
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || "Website audit request failed");
    }
    return res.json();
  }
}

export const continuousScreenObserver = new ContinuousScreenObserver();
