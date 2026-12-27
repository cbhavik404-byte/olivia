import React from "react";
import { motion, AnimatePresence } from "motion/react";
import { Heart, X, Volume2 } from "lucide-react";
import { KissAnimationType, PersonalityMode } from "../types";

interface KissOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  personality: PersonalityMode;
  onPlaySound?: () => void;
  animationType?: KissAnimationType;
  onChangeAnimationType?: (type: KissAnimationType) => void;
}

export default function KissOverlay({
  isOpen,
  onClose,
  onPlaySound,
  animationType = "floating_lips",
  onChangeAnimationType,
}: KissOverlayProps) {
  if (!isOpen) return null;

  const glyphs =
    animationType === "heart_burst"
      ? ["💖", "💗", "💓", "💞", "❤️"]
      : animationType === "love_letter_swarm"
      ? ["💌", "💋", "💝", "🌸", "💖"]
      : ["💋", "😘", "💖", "✨", "💋"];

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-40 pointer-events-none flex items-center justify-center overflow-hidden">
        {Array.from({ length: 14 }).map((_, idx) => {
          const left = 10 + ((idx * 17) % 80);
          const delay = (idx % 5) * 0.25;
          const symbol = glyphs[idx % glyphs.length];
          return (
            <motion.div
              key={idx}
              initial={{ opacity: 0, y: 120, scale: 0.7 }}
              animate={{ opacity: [0, 1, 1, 0], y: -260, scale: [0.8, 1.35, 1] }}
              transition={{ duration: 2.8, delay, repeat: Infinity }}
              className="absolute text-3xl sm:text-4xl select-none"
              style={{ left: `${left}%`, bottom: "18%" }}
            >
              {symbol}
            </motion.div>
          );
        })}

        <div className="absolute bottom-24 left-1/2 -translate-x-1/2 pointer-events-auto flex items-center gap-2 px-4 py-2 rounded-full bg-black/80 border border-rose-500/40 backdrop-blur-md shadow-xl text-xs text-rose-200">
          <Heart size={14} className="text-rose-400 fill-rose-400" />
          <span className="font-semibold">Mwah!</span>
          {onPlaySound && (
            <button
              onClick={onPlaySound}
              className="px-2 py-0.5 rounded-full bg-rose-500/20 hover:bg-rose-500/35 text-rose-200 flex items-center gap-1 cursor-pointer"
            >
              <Volume2 size={12} /> Replay
            </button>
          )}
          {onChangeAnimationType && (
            <button
              onClick={() => {
                const order: KissAnimationType[] = ["floating_lips", "heart_burst", "love_letter_swarm"];
                const next = order[(order.indexOf(animationType) + 1) % order.length];
                onChangeAnimationType(next);
              }}
              className="px-2 py-0.5 rounded-full bg-white/10 hover:bg-white/20 text-white/80 cursor-pointer"
            >
              Style
            </button>
          )}
          <button onClick={onClose} className="p-1 text-white/50 hover:text-white cursor-pointer">
            <X size={13} />
          </button>
        </div>
      </div>
    </AnimatePresence>
  );
}
