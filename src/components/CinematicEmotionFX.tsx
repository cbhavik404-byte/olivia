import React from "react";
import { NexaMood } from "../types";

interface CinematicEmotionFXProps {
  mood: NexaMood;
  isKissing?: boolean;
}

export default function CinematicEmotionFX({ mood }: CinematicEmotionFXProps) {
  let gradient = "rgba(245,158,11,0.06)";
  if (mood === "angry") gradient = "rgba(239,68,68,0.14)";
  else if (mood === "crying" || mood === "sad") gradient = "rgba(56,189,248,0.14)";
  else if (mood === "happy" || mood === "excited" || mood === "flattered") gradient = "rgba(251,191,36,0.1)";

  return (
    <div
      className="fixed inset-0 pointer-events-none z-0 transition-all duration-700"
      style={{
        background: `radial-gradient(circle at 50% 45%, ${gradient}, transparent 68%)`,
      }}
    />
  );
}
