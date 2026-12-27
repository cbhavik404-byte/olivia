import React, { useMemo, useState } from "react";
import { X, Search, Sparkles, Check } from "lucide-react";
import { PersonalityMode } from "../types";
import { getAllPersonalities } from "../personalities";

interface PersonalitySidebarProps {
  isOpen: boolean;
  onClose: () => void;
  currentPersonality: PersonalityMode;
  onSelectPersonality: (mode: PersonalityMode) => void;
}

export default function PersonalitySidebar({
  isOpen,
  onClose,
  currentPersonality,
  onSelectPersonality,
}: PersonalitySidebarProps) {
  const [search, setSearch] = useState("");
  const allPersonalities = useMemo(() => getAllPersonalities(), [isOpen]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return allPersonalities;
    return allPersonalities.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.shortName.toLowerCase().includes(q) ||
        p.title.toLowerCase().includes(q) ||
        p.tagline.toLowerCase().includes(q)
    );
  }, [allPersonalities, search]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-start bg-black/70 backdrop-blur-sm pointer-events-auto">
      <div className="w-full max-w-md h-full bg-[#090d16] border-r border-amber-500/25 shadow-2xl flex flex-col text-white">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <Sparkles size={18} className="text-amber-400" />
            <h2 className="text-base font-bold tracking-wide">AI Personalities</h2>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-white/60 hover:text-white cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-4 border-b border-white/10">
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/5 border border-white/10">
            <Search size={14} className="text-white/40" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Olivia, COCO, NEXA, Sensei, Elon..."
              className="w-full bg-transparent text-xs text-white outline-none placeholder:text-white/35"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5 custom-scrollbar">
          {filtered.map((p) => {
            const isSelected = p.id === currentPersonality;
            return (
              <button
                key={p.id}
                onClick={() => {
                  onSelectPersonality(p.id);
                  onClose();
                }}
                className={`w-full p-3.5 rounded-2xl border text-left transition-all cursor-pointer flex items-start gap-3 ${
                  isSelected
                    ? "bg-amber-500/15 border-amber-400/70 shadow-[0_0_20px_rgba(245,158,11,0.18)]"
                    : "bg-white/5 border-white/10 hover:bg-white/10"
                }`}
              >
                <div
                  className={`w-10 h-10 shrink-0 rounded-full bg-gradient-to-tr ${p.accentColor} flex items-center justify-center text-black font-black text-sm`}
                >
                  {p.avatarLetter}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm truncate">{p.name}</span>
                    {isSelected && <Check size={15} className="text-amber-400 shrink-0" />}
                  </div>
                  <p className="text-[11px] text-white/55 line-clamp-2 mt-0.5">{p.tagline}</p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex-1" onClick={onClose} />
    </div>
  );
}
