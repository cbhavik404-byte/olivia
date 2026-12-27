import React, { useEffect, useRef, useState } from "react";
import {
  Eye,
  Film,
  Flame,
  Droplets,
  Heart,
  Brain,
  Mic,
  Sparkles,
} from "lucide-react";
import { AppState, AvatarVocalEmotion, NexaMood } from "../types";
import {
  AvatarCharacterId,
  CustomVideoEntry,
  DEFAULT_VIDEO_URLS,
  VideoSlot,
  fetchCustomVideos,
  getActiveCharacter,
  isImageMedia,
  setActiveCharacter,
} from "../services/customVideoService";
import { voiceEmotionService } from "../services/voiceEmotionService";

interface VisualizerProps {
  state: AppState;
  mood: NexaMood;
  isKissing?: boolean;
  isShy?: boolean;
  showMemeVideo?: boolean;
  isDancing?: boolean;
  isSinging?: boolean;
  isSpeaking?: boolean;
  songTitle?: string;
  audioEnergy?: number;
  spokenText?: string;
  onStopAnimation?: () => void;
  onDismissMeme?: () => void;
  onKissEnd?: () => void;
  onDismissShy?: () => void;
  onOpenVideoManager?: () => void;
}

const CHARACTER_PILLS: Array<{
  id: AvatarCharacterId;
  label: string;
  emoji: string;
  activeClass: string;
}> = [
  {
    id: "purple",
    label: "Purple",
    emoji: "💜",
    activeClass:
      "bg-gradient-to-r from-violet-500 to-purple-500 text-white shadow-[0_0_16px_rgba(168,85,247,0.65)]",
  },
  {
    id: "pink",
    label: "Pink",
    emoji: "💖",
    activeClass:
      "bg-gradient-to-r from-pink-500 to-rose-500 text-white shadow-[0_0_16px_rgba(236,72,153,0.7)]",
  },
  {
    id: "realistic",
    label: "Realistic",
    emoji: "✨",
    activeClass:
      "bg-gradient-to-r from-amber-500 to-orange-500 text-black shadow-[0_0_16px_rgba(245,158,11,0.65)]",
  },
];

const SLOT_META: Record<VideoSlot, { label: string; dotClass: string }> = {
  looking: { label: "Continuous Looking", dotClass: "bg-emerald-400" },
  thinking: { label: "Thinking", dotClass: "bg-cyan-400" },
  talking: { label: "Talking", dotClass: "bg-amber-400" },
  kiss: { label: "Flying Kiss", dotClass: "bg-pink-400" },
  crying: { label: "Crying", dotClass: "bg-sky-400" },
  angry: { label: "Angry", dotClass: "bg-rose-500" },
};

const videoBlobUrlCache = new Map<string, string>();
const videoPrefetchInFlight = new Map<string, Promise<string>>();

function preloadMediaIntoMemory(rawUrl: string): Promise<string> {
  if (!rawUrl || rawUrl.startsWith("data:") || rawUrl.startsWith("blob:")) {
    return Promise.resolve(rawUrl);
  }
  const existing = videoBlobUrlCache.get(rawUrl);
  if (existing) return Promise.resolve(existing);

  const pending = videoPrefetchInFlight.get(rawUrl);
  if (pending) return pending;

  const p = fetch(rawUrl)
    .then(async (res) => {
      if (!res.ok) return rawUrl;
      const blob = await res.blob();
      if (blob.size > 0 && blob.size <= 35 * 1024 * 1024) {
        const objUrl = URL.createObjectURL(blob);
        videoBlobUrlCache.set(rawUrl, objUrl);
        return objUrl;
      }
      return rawUrl;
    })
    .catch(() => rawUrl)
    .finally(() => {
      videoPrefetchInFlight.delete(rawUrl);
    });

  videoPrefetchInFlight.set(rawUrl, p);
  return p;
}

interface MediaLayerState {
  src: string;
  rawSrc: string;
  isPhoto: boolean;
}

export default function Visualizer({
  state,
  mood,
  isKissing = false,
  isShy = false,
  showMemeVideo = false,
  isDancing = false,
  isSinging = false,
  isSpeaking = false,
  songTitle,
  audioEnergy = 0,
  onStopAnimation,
  onDismissMeme,
  onKissEnd,
  onDismissShy,
  onOpenVideoManager,
}: VisualizerProps) {
  const [character, setCharacter] = useState<AvatarCharacterId>(() =>
    getActiveCharacter()
  );
  const [customVideos, setCustomVideos] = useState<CustomVideoEntry[]>([]);
  const [vocalEmotion, setVocalEmotion] = useState<AvatarVocalEmotion>(() =>
    voiceEmotionService.getCurrentEmotion()
  );

  const loadVideos = async () => {
    setCharacter(getActiveCharacter());
    const list = await fetchCustomVideos();
    setCustomVideos(list);
  };

  useEffect(() => {
    loadVideos();
    const handler = () => {
      loadVideos();
    };
    window.addEventListener("nexa-custom-videos-updated", handler);
    const unsub = voiceEmotionService.subscribe((snap) => {
      setVocalEmotion(snap.emotion);
    });
    return () => {
      window.removeEventListener("nexa-custom-videos-updated", handler);
      unsub();
    };
  }, []);

  // Background preload all media slots for the active character so slot switches are instant with zero blank frames
  useEffect(() => {
    const urlsToWarm = new Set<string>(Object.values(DEFAULT_VIDEO_URLS));
    urlsToWarm.add("/shy.mp4");
    for (const v of customVideos) {
      if (v.characterId === character && v.urlPath) {
        urlsToWarm.add(v.urlPath);
      }
    }
    urlsToWarm.forEach((u) => {
      void preloadMediaIntoMemory(u);
    });
  }, [character, customVideos]);

  // Strictly gate talking video on active speech/singing/dancing
  const activelyVocal =
    state === "speaking" ||
    Boolean(isSpeaking) ||
    Boolean(isSinging) ||
    Boolean(isDancing);

  let rawSlot: VideoSlot = "looking";
  if (isKissing) {
    rawSlot = "kiss";
  } else if (mood === "angry" || vocalEmotion === "angry") {
    rawSlot = "angry";
  } else if (
    mood === "crying" ||
    mood === "sad" ||
    vocalEmotion === "crying" ||
    vocalEmotion === "sad"
  ) {
    rawSlot = "crying";
  } else if (activelyVocal) {
    rawSlot = "talking";
  } else if (state === "processing") {
    rawSlot = "thinking";
  } else {
    rawSlot = "looking";
  }

  // Anti-cut hysteresis: prevent brief micro-gaps between audio sentences from chopping/restarting videos
  const [activeSlot, setActiveSlot] = useState<VideoSlot>(rawSlot);
  useEffect(() => {
    if (rawSlot === activeSlot) return;
    if (
      rawSlot === "kiss" ||
      rawSlot === "angry" ||
      rawSlot === "crying" ||
      rawSlot === "talking"
    ) {
      setActiveSlot(rawSlot);
      return;
    }
    const holdMs = activeSlot === "talking" ? 340 : rawSlot === "thinking" ? 70 : 120;
    const t = setTimeout(() => setActiveSlot(rawSlot), holdMs);
    return () => clearTimeout(t);
  }, [rawSlot, activeSlot]);

  const customMatch = customVideos.find(
    (v) => v.characterId === character && v.slot === activeSlot
  );
  const characterIdleFallback = customVideos.find(
    (v) => v.characterId === character && v.slot === "looking"
  );

  // Prefer the selected character's own uploaded media/idle slot before bundled Purple fallback
  const resolvedEntry = !isShy ? customMatch || characterIdleFallback : undefined;
  const targetRawSrc = isShy
    ? "/shy.mp4"
    : resolvedEntry?.urlPath || DEFAULT_VIDEO_URLS[activeSlot];
  const targetIsPhoto = !isShy && Boolean(resolvedEntry) && isImageMedia(resolvedEntry);

  // Dual-layer persistent crossfade buffers so switching media never wipes the canvas to blank black
  const initialCachedSrc = videoBlobUrlCache.get(targetRawSrc) || targetRawSrc;
  const [layers, setLayers] = useState<[MediaLayerState, MediaLayerState]>([
    { src: initialCachedSrc, rawSrc: targetRawSrc, isPhoto: targetIsPhoto },
    { src: initialCachedSrc, rawSrc: targetRawSrc, isPhoto: targetIsPhoto },
  ]);
  const [visibleLayer, setVisibleLayer] = useState<0 | 1>(0);
  const layersRef = useRef(layers);
  layersRef.current = layers;
  const visibleLayerRef = useRef<0 | 1>(0);
  visibleLayerRef.current = visibleLayer;
  const pendingSwapRef = useRef<{ layerIdx: 0 | 1; rawSrc: string } | null>(null);
  const layerRefs = useRef<[HTMLVideoElement | null, HTMLVideoElement | null]>([null, null]);

  useEffect(() => {
    let cancelled = false;
    const frontIdx = visibleLayerRef.current;
    const current = layersRef.current[frontIdx];
    if (current.rawSrc === targetRawSrc && current.isPhoto === targetIsPhoto) {
      pendingSwapRef.current = null;
      return;
    }

    const nextIdx: 0 | 1 = frontIdx === 0 ? 1 : 0;
    let safetyTimer: ReturnType<typeof setTimeout> | null = null;

    void preloadMediaIntoMemory(targetRawSrc).then((resolvedUrl) => {
      if (cancelled) return;
      const existingStandby = layersRef.current[nextIdx];
      const vidEl = layerRefs.current[nextIdx];

      // If standby buffer already has this exact media loaded and ready, reveal seamlessly immediately
      if (
        existingStandby.src === resolvedUrl &&
        existingStandby.rawSrc === targetRawSrc &&
        existingStandby.isPhoto === targetIsPhoto &&
        (targetIsPhoto || (vidEl && vidEl.readyState >= 2))
      ) {
        if (vidEl) {
          if (isKissing || isShy) vidEl.currentTime = 0;
          vidEl.play().catch(() => {});
        }
        pendingSwapRef.current = null;
        setVisibleLayer(nextIdx);
        return;
      }

      pendingSwapRef.current = { layerIdx: nextIdx, rawSrc: targetRawSrc };
      setLayers((prev) => {
        const copy: [MediaLayerState, MediaLayerState] = [{ ...prev[0] }, { ...prev[1] }];
        copy[nextIdx] = {
          src: resolvedUrl,
          rawSrc: targetRawSrc,
          isPhoto: targetIsPhoto,
        };
        return copy;
      });

      safetyTimer = setTimeout(() => {
        if (cancelled) return;
        if (
          pendingSwapRef.current &&
          pendingSwapRef.current.layerIdx === nextIdx &&
          pendingSwapRef.current.rawSrc === targetRawSrc
        ) {
          pendingSwapRef.current = null;
          setVisibleLayer(nextIdx);
        }
      }, 650);
    });

    return () => {
      cancelled = true;
      if (safetyTimer) clearTimeout(safetyTimer);
    };
  }, [targetRawSrc, targetIsPhoto, isKissing, isShy]);

  const handleLayerReady = (layerIdx: 0 | 1, rawSrc: string) => {
    const vid = layerRefs.current[layerIdx];
    if (vid) {
      vid.play().catch(() => {});
    }
    if (
      pendingSwapRef.current &&
      pendingSwapRef.current.layerIdx === layerIdx &&
      pendingSwapRef.current.rawSrc === rawSrc
    ) {
      pendingSwapRef.current = null;
      setVisibleLayer(layerIdx);
    }
  };

  // Ensure active visible video always keeps playing smoothly
  useEffect(() => {
    const activeVid = layerRefs.current[visibleLayer];
    if (activeVid && !layers[visibleLayer].isPhoto) {
      activeVid.play().catch(() => {});
    }
  }, [visibleLayer, layers]);

  // If Kiss triggers while a static image is shown (no video onEnded event), settle cleanly
  useEffect(() => {
    if (isKissing && targetIsPhoto) {
      const t = setTimeout(() => onKissEnd?.(), 3200);
      return () => clearTimeout(t);
    }
  }, [isKissing, targetIsPhoto, onKissEnd]);

  const scaleBoost = 1.01 + Math.min(0.025, audioEnergy * 0.05);
  const activeCharMeta =
    CHARACTER_PILLS.find((c) => c.id === character) || CHARACTER_PILLS[2];
  const slotInfo = isShy
    ? { label: "Blushing", dotClass: "bg-pink-400" }
    : SLOT_META[activeSlot];

  const renderSlotIcon = () => {
    if (isShy || activeSlot === "kiss") return <Heart size={13} className="text-pink-300" />;
    if (activeSlot === "angry") return <Flame size={13} className="text-rose-400" />;
    if (activeSlot === "crying") return <Droplets size={13} className="text-sky-300" />;
    if (activeSlot === "talking") return <Mic size={13} className="text-amber-300" />;
    if (activeSlot === "thinking") return <Brain size={13} className="text-cyan-300" />;
    return <Eye size={13} className="text-white/80" />;
  };

  return (
    <div className="relative w-full h-full flex items-center justify-center select-none pointer-events-none">
      {/* Centered 16:9 Stage Column (Toolbar + Video Frame aligned flush left & right) */}
      <div className="flex flex-col items-center justify-center gap-2 w-[min(94vw,calc((100dvh-190px)*16/9),1040px)] min-w-[280px]">
        {/* Stage Top Toolbar Row */}
        <div className="w-full flex items-center justify-between gap-2 pointer-events-auto">
          <div className="flex items-center gap-1 p-1 rounded-full bg-black/75 border border-white/10 backdrop-blur-md shadow-xl">
            {CHARACTER_PILLS.map((pill) => {
              const isSelected = character === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => {
                    setCharacter(pill.id);
                    setActiveCharacter(pill.id);
                  }}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                    isSelected
                      ? pill.activeClass
                      : "text-white/70 hover:text-white hover:bg-white/10"
                  }`}
                >
                  <span>{pill.emoji}</span>
                  <span>{pill.label}</span>
                  {isSelected && (
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        pill.id === "realistic" ? "bg-black/80" : "bg-white"
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {onOpenVideoManager ? (
            <button
              type="button"
              onClick={onOpenVideoManager}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-black/75 hover:bg-white/10 border border-white/15 text-xs font-semibold text-white/90 backdrop-blur-md shadow-xl transition-all hover:scale-[1.02] cursor-pointer"
              title="Open 12-Video Matrix Manager"
            >
              <Film size={13} className="text-amber-400" />
              <span>12-Video Matrix</span>
            </button>
          ) : (
            <div />
          )}
        </div>

        {/* 16:9 Photo / Video Frame with Dual-Layer Crossfade */}
        <div className="relative w-full aspect-video rounded-2xl md:rounded-3xl overflow-hidden bg-black border border-white/15 shadow-[0_0_80px_rgba(0,0,0,0.95)] flex items-center justify-center">
          {([0, 1] as const).map((idx) => {
            const layer = layers[idx];
            const isFront = visibleLayer === idx;
            return (
              <div
                key={idx}
                className={`absolute inset-0 transition-opacity duration-200 ${
                  isFront ? "opacity-100 z-[2]" : "opacity-0 z-[1]"
                }`}
              >
                {layer.isPhoto ? (
                  <img
                    src={layer.src}
                    alt={`${activeCharMeta.label} ${slotInfo.label}`}
                    onLoad={() => handleLayerReady(idx, layer.rawSrc)}
                    style={{ transform: `scale(${scaleBoost})` }}
                    className="w-full h-full object-cover transition-transform duration-150"
                  />
                ) : (
                  <video
                    ref={(el) => {
                      layerRefs.current[idx] = el;
                    }}
                    src={layer.src}
                    preload="auto"
                    autoPlay
                    loop={!isKissing && !isShy}
                    muted
                    playsInline
                    onLoadedData={() => handleLayerReady(idx, layer.rawSrc)}
                    onCanPlay={() => handleLayerReady(idx, layer.rawSrc)}
                    onEnded={() => {
                      if (!isFront) return;
                      if (isKissing) {
                        onKissEnd?.();
                        return;
                      }
                      if (isShy) {
                        onDismissShy?.();
                        return;
                      }
                      const v = layerRefs.current[idx];
                      if (v) {
                        v.currentTime = 0;
                        v.play().catch(() => {});
                      }
                    }}
                    style={{ transform: `scale(${scaleBoost})` }}
                    className="w-full h-full object-cover transition-transform duration-150"
                  />
                )}
              </div>
            );
          })}

          {/* Subtle Edge Vignette blending into dark backdrop */}
          <div
            className="absolute inset-0 z-[3] pointer-events-none"
            style={{
              background:
                "radial-gradient(ellipse at 50% 48%, transparent 58%, rgba(2,5,8,0.68) 100%)",
            }}
          />

          {/* Top-Left Active Character Badge */}
          <div className="absolute top-3 left-3 z-20 flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-xs font-semibold text-white shadow-lg">
            <span>{activeCharMeta.emoji}</span>
            <span>{activeCharMeta.label}</span>
          </div>

          {/* Top-Right Active State Badge */}
          <div className="absolute top-3 right-3 z-20 flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-xs font-medium text-white/85 shadow-lg">
            {renderSlotIcon()}
            <span>{slotInfo.label}</span>
          </div>

          {/* Bottom-Left Subtle Status Caption */}
          <div className="absolute bottom-3 left-3.5 z-20 flex items-center gap-1.5 text-[10px] font-mono tracking-widest uppercase text-white/80 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
            <span className={`w-1.5 h-1.5 rounded-full ${slotInfo.dotClass}`} />
            <span>
              {activeCharMeta.label.toUpperCase()} • {slotInfo.label.toUpperCase()}
            </span>
          </div>

          {/* Active Audio / Mood Halo (no extra layer over clean Kiss video) */}
          {(activelyVocal || activeSlot === "angry" || activeSlot === "crying") && !isKissing && (
            <div
              className="absolute inset-0 pointer-events-none transition-opacity duration-500 opacity-35"
              style={{
                boxShadow:
                  activeSlot === "angry"
                    ? "inset 0 0 90px rgba(239,68,68,0.5)"
                    : activeSlot === "crying"
                    ? "inset 0 0 90px rgba(56,189,248,0.45)"
                    : "inset 0 0 70px rgba(245,158,11,0.3)",
              }}
            />
          )}

          {(isSinging || isDancing) && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 pointer-events-auto flex items-center gap-2.5 px-4 py-2 rounded-full bg-black/75 border border-pink-500/40 text-xs font-semibold text-pink-200 backdrop-blur-md shadow-xl z-20">
              <Sparkles size={13} className="text-pink-400" />
              <span>{isSinging ? `♪ ${songTitle || "Singing"} ♪` : "Dancing Mode"}</span>
              {onStopAnimation && (
                <button
                  onClick={onStopAnimation}
                  className="px-2.5 py-0.5 rounded-full bg-pink-500/30 hover:bg-pink-500/50 text-white text-[11px] font-bold cursor-pointer"
                >
                  Stop
                </button>
              )}
            </div>
          )}

          {showMemeVideo && (
            <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/70 backdrop-blur-sm pointer-events-auto p-4">
              <div className="relative max-w-md w-full rounded-2xl border border-amber-500/40 bg-[#0b101b] p-6 text-center shadow-2xl">
                <p className="text-sm font-semibold text-amber-300 mb-4">
                  Safety boundary active — let&apos;s keep things positive and constructive!
                </p>
                {onDismissMeme && (
                  <button
                    onClick={onDismissMeme}
                    className="px-4 py-2 rounded-xl bg-amber-500 text-black text-xs font-bold cursor-pointer"
                  >
                    Continue
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
