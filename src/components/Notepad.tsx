import React, { useMemo, useState } from "react";
import {
  X,
  Copy,
  Check,
  Trash2,
  Download,
  Notebook,
  Send,
  Sparkles,
  Volume2,
  CheckCircle2,
  Plus,
  Loader2,
  AlertCircle,
  Code2,
  FileText,
  Wand2,
} from "lucide-react";
import { notepadSyncService } from "../services/notepadSyncService";

export type NotepadMode = "code" | "prompt" | "notes";

export interface NotepadReplyResult {
  replyText: string;
  suggestedContent?: string | null;
}

interface NotepadProps {
  isOpen: boolean;
  onClose: () => void;
  content: string;
  onChange: (val: string) => void;
  activePersonaName?: string;
  onAskOliviya: (payload: {
    content: string;
    instruction: string;
    mode: NotepadMode;
  }) => Promise<NotepadReplyResult>;
  onSpeakReply?: (text: string) => void;
}

const STARTER_TEMPLATES: Record<NotepadMode, { label: string; content: string }> = {
  code: {
    label: "Starter Snippet",
    content: `// Active Project Code\nexport async function runTask(input: string) {\n  // Paste your function or component here for Oliviya to review, fix, or refactor\n  return { ok: true, input };\n}\n`,
  },
  prompt: {
    label: "Prompt Template",
    content: `# System Prompt Draft\nRole: Senior AI Architect\nObjective: \nConstraints:\n- Be concise, accurate, and directly actionable.\n`,
  },
  notes: {
    label: "Workspace Brief",
    content: `Project Goals:\n1. \n2. \n\nOpen Questions for Oliviya:\n- \n`,
  },
};

const QUICK_ACTIONS: Record<NotepadMode, { label: string; instruction: string }[]> = {
  code: [
    { label: "Analyze & Fix", instruction: "Review this code for bugs, edge cases, and runtime issues, explain briefly, and provide the corrected version inside [NOTEPAD_START]...[NOTEPAD_END]." },
    { label: "Refactor Cleanly", instruction: "Refactor this code to be cleaner, faster, and well-typed, and output the full updated code inside [NOTEPAD_START]...[NOTEPAD_END]." },
    { label: "Explain Logic", instruction: "Explain step by step what this code currently does and suggest concrete improvements." },
  ],
  prompt: [
    { label: "Upgrade Prompt", instruction: "Upgrade this into a high-leverage production prompt with clear Role, Objective, Constraints, and Output Format inside [NOTEPAD_START]...[NOTEPAD_END]." },
    { label: "Tighten & Clarify", instruction: "Tighten this prompt by removing ambiguity and contradictions, returning the improved prompt inside [NOTEPAD_START]...[NOTEPAD_END]." },
    { label: "Critique", instruction: "Identify weak spots or missing instructions in this prompt draft." },
  ],
  notes: [
    { label: "Summarize", instruction: "Summarize the key points, decisions, and next actions cleanly." },
    { label: "Turn into Plan", instruction: "Organize these notes into a clear, actionable step-by-step plan inside [NOTEPAD_START]...[NOTEPAD_END]." },
    { label: "Polish & Expand", instruction: "Polish and structure these notes professionally inside [NOTEPAD_START]...[NOTEPAD_END]." },
  ],
};

export default function Notepad({
  isOpen,
  onClose,
  content,
  onChange,
  activePersonaName = "Oliviya",
  onAskOliviya,
  onSpeakReply,
}: NotepadProps) {
  const [mode, setMode] = useState<NotepadMode>(() => notepadSyncService.getActiveMode());
  const [instruction, setInstruction] = useState("");
  const [copied, setCopied] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [suggestedContent, setSuggestedContent] = useState<string | null>(null);
  const [appliedNotice, setAppliedNotice] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const stats = useMemo(() => {
    const trimmed = content || "";
    const lines = trimmed ? trimmed.split("\n").length : 0;
    const words = trimmed.trim() ? trimmed.trim().split(/\s+/).length : 0;
    const snap = notepadSyncService.syncLiveContent(trimmed, mode);
    return {
      lines,
      words,
      chars: trimmed.length,
      categories: snap.categoriesDetected,
      blocks: snap.blocks.length,
    };
  }, [content, mode]);

  if (!isOpen) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  const handleDownload = () => {
    const ext = mode === "code" ? "ts" : mode === "prompt" ? "md" : "txt";
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `nexa-${mode}-${new Date().toISOString().slice(0, 10)}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const runSend = async (customInstruction?: string) => {
    const effectiveInstruction = (customInstruction ?? instruction).trim();
    if (!content.trim() && !effectiveInstruction) {
      setErrorMsg("Write notes, code, or an instruction first so Oliviya has something to work on.");
      return;
    }

    setIsAnalyzing(true);
    setErrorMsg(null);
    setAppliedNotice(false);
    try {
      const result = await onAskOliviya({
        content,
        instruction:
          effectiveInstruction ||
          `Analyze what is in this ${mode} workspace, respond concisely, and if updates help, return the updated text inside [NOTEPAD_START]...[NOTEPAD_END].`,
        mode,
      });
      setReplyText(result.replyText || "");
      setSuggestedContent(result.suggestedContent || null);
      if (!customInstruction) setInstruction("");
    } catch (err: any) {
      setErrorMsg(err?.message || "Could not reach Oliviya. Check connection and try again.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleApplySuggestion = () => {
    if (!suggestedContent) return;
    onChange(suggestedContent);
    setAppliedNotice(true);
    setTimeout(() => setAppliedNotice(false), 2000);
  };

  const handleAppendSuggestion = () => {
    if (!suggestedContent) return;
    onChange(content ? `${content.trimEnd()}\n\n${suggestedContent}` : suggestedContent);
    setAppliedNotice(true);
    setTimeout(() => setAppliedNotice(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-5 pointer-events-auto">
      <div className="w-full max-w-4xl h-[86vh] flex flex-col rounded-3xl bg-[#090d16] border border-amber-500/30 shadow-2xl overflow-hidden text-white">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 border-b border-white/10 bg-[#0d1424]">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center shrink-0">
              <Notebook size={16} className="text-amber-400" />
            </div>
            <div>
              <h2 className="text-sm font-bold tracking-wide flex items-center gap-2">
                Collaboration Notepad
                <span className="text-[10px] font-mono font-semibold uppercase px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  Live Sync
                </span>
              </h2>
              <p className="text-[11px] text-white/50">
                Write code, prompts, or notes and collaborate directly with {activePersonaName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Mode Switcher */}
            <div className="flex items-center p-0.5 rounded-xl bg-black/40 border border-white/10">
              {(
                [
                  { id: "code", label: "Code", icon: Code2 },
                  { id: "prompt", label: "Prompt", icon: Wand2 },
                  { id: "notes", label: "Notes", icon: FileText },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  onClick={() => {
                    setMode(id);
                    notepadSyncService.setActiveMode(id);
                  }}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                    mode === id
                      ? "bg-amber-500 text-black font-semibold"
                      : "text-white/65 hover:text-white"
                  }`}
                >
                  <Icon size={12} />
                  {label}
                </button>
              ))}
            </div>

            <button
              onClick={handleCopy}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium cursor-pointer"
            >
              {copied ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
              {copied ? "Copied" : "Copy"}
            </button>
            <button
              onClick={handleDownload}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium cursor-pointer"
            >
              <Download size={13} /> Save
            </button>
            {content && (
              <button
                onClick={() => onChange("")}
                className="p-1.5 rounded-xl bg-white/5 hover:bg-rose-500/20 text-white/60 hover:text-rose-300 cursor-pointer"
                title="Clear workspace"
              >
                <Trash2 size={14} />
              </button>
            )}
            <button
              onClick={onClose}
              className="p-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-white/60 hover:text-white cursor-pointer"
              title="Close Notepad"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Main Workspace Body */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
          {/* Editor Column */}
          <div className="flex-1 min-h-0 flex flex-col relative">
            {!content.trim() && (
              <div className="px-4 py-2 bg-white/[0.03] border-b border-white/5 flex items-center justify-between gap-2 text-xs">
                <span className="text-white/50">
                  Start typing below or load a template ({mode}):
                </span>
                <button
                  onClick={() => onChange(STARTER_TEMPLATES[mode].content)}
                  className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 font-medium cursor-pointer"
                >
                  Insert {STARTER_TEMPLATES[mode].label}
                </button>
              </div>
            )}

            <textarea
              value={content}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                  e.preventDefault();
                  void runSend();
                }
              }}
              placeholder={
                mode === "code"
                  ? "Paste or write code here... Press Ctrl+Enter to send to Oliviya for review or patching."
                  : mode === "prompt"
                  ? "Draft your AI prompt here... Press Ctrl+Enter to have Oliviya upgrade or test it."
                  : "Write notes, scripts, ideas, or tasks here... Oliviya automatically reads this workspace in chat and live voice."
              }
              className={`flex-1 w-full p-4 sm:p-5 bg-black/50 text-sm text-white/95 leading-relaxed outline-none resize-none ${
                mode === "code" ? "font-mono" : "font-sans"
              }`}
            />

            {/* Status & Metrics Bar */}
            <div className="px-4 py-1.5 border-t border-white/10 bg-[#0b101d] flex items-center justify-between text-[11px] font-mono text-white/50 tabular-nums whitespace-nowrap overflow-x-auto gap-4">
              <div className="flex items-center gap-3">
                <span>{stats.lines} lines</span>
                <span>{stats.words} words</span>
                <span>{stats.chars} chars</span>
                {stats.blocks > 0 && (
                  <span className="text-emerald-300/80">
                    {stats.blocks} indexed ({stats.categories.join(", ")})
                  </span>
                )}
              </div>
              <span className="text-white/40 hidden sm:inline">
                Shortcut: Ctrl+Enter to Send
              </span>
            </div>
          </div>

          {/* Right/Bottom Collaboration Drawer */}
          {(replyText || errorMsg || isAnalyzing) && (
            <div className="lg:w-[380px] border-t lg:border-t-0 lg:border-l border-white/10 bg-[#0b1120] flex flex-col max-h-[38vh] lg:max-h-full">
              <div className="px-4 py-2.5 border-b border-white/10 flex items-center justify-between bg-white/[0.02]">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                  <Sparkles size={14} />
                  <span>{activePersonaName} Collaboration</span>
                </div>
                <div className="flex items-center gap-1.5">
                  {replyText && onSpeakReply && (
                    <button
                      onClick={() => onSpeakReply(replyText)}
                      className="flex items-center gap-1 px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] text-white/85 cursor-pointer"
                      title="Speak reply aloud"
                    >
                      <Volume2 size={12} />
                      Speak
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setReplyText("");
                      setSuggestedContent(null);
                      setErrorMsg(null);
                    }}
                    className="p-1 rounded-lg hover:bg-white/10 text-white/50 hover:text-white cursor-pointer"
                    title="Dismiss reply"
                  >
                    <X size={13} />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs leading-relaxed">
                {isAnalyzing && (
                  <div className="flex items-center gap-2 text-amber-300 py-4">
                    <Loader2 size={15} className="animate-spin" />
                    <span>Reading your {mode} workspace and drafting response...</span>
                  </div>
                )}

                {errorMsg && (
                  <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-200 space-y-2">
                    <div className="flex items-start gap-2">
                      <AlertCircle size={15} className="shrink-0 mt-0.5 text-rose-400" />
                      <span>{errorMsg}</span>
                    </div>
                    <button
                      onClick={() => void runSend()}
                      className="px-2.5 py-1 rounded-lg bg-rose-500/25 hover:bg-rose-500/35 text-xs font-semibold cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                )}

                {replyText && (
                  <div className="text-white/90 whitespace-pre-wrap">{replyText}</div>
                )}

                {suggestedContent && (
                  <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-2.5">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-emerald-300">
                      <span>Proposed Notepad Update Ready</span>
                      {appliedNotice && (
                        <span className="flex items-center gap-1 text-emerald-200">
                          <CheckCircle2 size={12} /> Applied
                        </span>
                      )}
                    </div>
                    <pre className="max-h-36 overflow-y-auto text-[11px] font-mono text-white/80 bg-black/50 p-2.5 rounded-lg whitespace-pre-wrap">
                      {suggestedContent}
                    </pre>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={handleApplySuggestion}
                        className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black font-semibold text-xs cursor-pointer"
                      >
                        <CheckCircle2 size={13} /> Replace in Notepad
                      </button>
                      <button
                        onClick={handleAppendSuggestion}
                        className="flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-white font-medium text-xs cursor-pointer"
                      >
                        <Plus size={13} /> Append
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Bottom Collaboration Action Bar */}
        <div className="px-4 sm:px-5 py-3 border-t border-white/10 bg-[#0d1424] space-y-2.5">
          {/* Quick Actions */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {QUICK_ACTIONS[mode].map((qa) => (
              <button
                key={qa.label}
                disabled={isAnalyzing}
                onClick={() => void runSend(qa.instruction)}
                className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-amber-500/20 border border-white/10 hover:border-amber-500/40 text-[11px] font-medium text-white/80 hover:text-amber-200 transition cursor-pointer disabled:opacity-40"
              >
                {qa.label}
              </button>
            ))}
          </div>

          {/* Prompt Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runSend();
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              placeholder={`Ask ${activePersonaName} about what's in this ${mode} workspace (or type what to write/update)...`}
              className="flex-1 px-3.5 py-2 rounded-xl bg-black/60 border border-white/15 focus:border-amber-400/60 text-xs sm:text-sm text-white placeholder-white/40 outline-none"
            />
            <button
              type="submit"
              disabled={isAnalyzing}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-black font-bold text-xs sm:text-sm transition cursor-pointer shrink-0"
            >
              {isAnalyzing ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
              <span>{isAnalyzing ? "Thinking..." : `Send to ${activePersonaName}`}</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
