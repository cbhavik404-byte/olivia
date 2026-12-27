import React, { useState } from "react";
import { ExternalLink, Flame, Laugh, RefreshCw, X } from "lucide-react";
import { MemeResult } from "../types";

interface MemeCardProps {
  meme: MemeResult;
  totalCount?: number;
  currentIndex?: number;
  compact?: boolean;
  onNext?: () => void;
  onRoast?: (meme: MemeResult) => void;
  onReactVoice?: (meme: MemeResult) => void;
  onClose?: () => void;
}

const LAUGHTER_LABEL: Record<NonNullable<MemeResult["laughterTier"]>, string> = {
  giggle: "Soft giggle",
  chuckle: "Warm chuckle",
  warm: "Open laugh",
  resonant: "Full belly laugh",
};

export const MemeCard: React.FC<MemeCardProps> = ({
  meme,
  totalCount = 1,
  currentIndex = 0,
  compact = false,
  onNext,
  onRoast,
  onReactVoice,
  onClose,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const showImage = Boolean(meme.imageUrl && !imgFailed);
  const safeHref =
    meme.sourceUrl && /^https?:\/\//i.test(meme.sourceUrl)
      ? meme.sourceUrl
      : undefined;
  const laughLabel = meme.laughterTier ? LAUGHTER_LABEL[meme.laughterTier] : "Warm laugh";

  return (
    <div
      className={`w-full rounded-2xl border border-white/10 bg-[#0b101b]/95 text-white overflow-hidden shadow-xl ${
        compact ? "max-w-sm" : ""
      }`}
    >
      {/* Top quiet header row */}
      <div className="flex items-start justify-between gap-3 px-4 pt-3.5 pb-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-[11px] text-white/50 tabular-nums">
            <span className="truncate">{meme.sourceName || "Web"}</span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap shrink-0">{laughLabel}</span>
            {totalCount > 1 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="whitespace-nowrap shrink-0 font-mono">
                  {currentIndex + 1}/{totalCount}
                </span>
              </>
            )}
          </div>
          <h4 className="text-sm sm:text-base font-semibold text-white leading-snug mt-0.5 text-balance">
            {meme.title}
          </h4>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] min-w-[36px] -mr-1.5 -mt-1 flex items-center justify-center rounded-lg text-white/50 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            title="Dismiss meme"
            aria-label="Dismiss meme"
          >
            <X size={16} />
          </button>
        )}
      </div>

      {/* Media or resilient typographic meme canvas */}
      <div className="px-4 pb-3">
        {showImage ? (
          <div className="rounded-xl overflow-hidden bg-black/50 mb-3">
            <img
              src={meme.imageUrl}
              alt={meme.title}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className={`w-full ${
                compact ? "max-h-44" : "max-h-60"
              } object-contain bg-black/60`}
            />
          </div>
        ) : (
          <div className="rounded-xl bg-gradient-to-br from-slate-900 via-[#121626] to-[#1a1216] px-4 py-4 mb-2 flex flex-col justify-between gap-2.5 border border-white/5">
            {meme.setupText && (
              <p className="text-xs sm:text-sm font-medium text-white/80 leading-relaxed">
                {meme.setupText}
              </p>
            )}
            {meme.punchlineText && (
              <p className="text-sm sm:text-base font-semibold text-amber-300 leading-snug">
                {meme.punchlineText}
              </p>
            )}
            {meme.visualContext && (
              <p className="text-[11px] text-white/45 leading-relaxed pt-1 border-t border-white/5">
                {meme.visualContext}
              </p>
            )}
          </div>
        )}

        {showImage && (meme.setupText || meme.punchlineText) && (
          <div className="space-y-1 mb-2">
            {meme.setupText && (
              <p className="text-xs text-white/75 leading-relaxed">{meme.setupText}</p>
            )}
            {meme.punchlineText && (
              <p className="text-xs sm:text-sm font-semibold text-amber-300 leading-snug">
                {meme.punchlineText}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Action bar with single-line controls & comfortable touch hitboxes */}
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-t border-white/10 bg-black/25 overflow-x-auto scrollbar-none">
        <div className="flex items-center gap-1.5 shrink-0">
          {totalCount > 1 && onNext && (
            <button
              type="button"
              onClick={onNext}
              className="min-h-[38px] sm:min-h-[34px] px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw size={13} />
              <span>Next meme</span>
            </button>
          )}
          {onRoast && (
            <button
              type="button"
              onClick={() => onRoast(meme)}
              className="min-h-[38px] sm:min-h-[34px] px-3 py-1.5 rounded-lg bg-white/5 hover:bg-rose-500/20 text-white/80 hover:text-rose-200 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Flame size={13} />
              <span>Roast it</span>
            </button>
          )}
          {onReactVoice && (
            <button
              type="button"
              onClick={() => onReactVoice(meme)}
              className="min-h-[38px] sm:min-h-[34px] px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-amber-500/15 text-white/80 hover:text-amber-200 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Hear reaction aloud"
            >
              <Laugh size={13} />
              <span>React</span>
            </button>
          )}
        </div>
        {safeHref && (
          <a
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[38px] sm:min-h-[34px] px-2.5 py-1.5 rounded-lg text-white/55 hover:text-white hover:bg-white/10 text-xs font-medium flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
          >
            <span>Open source</span>
            <ExternalLink size={12} />
          </a>
        )}
      </div>
    </div>
  );
};
