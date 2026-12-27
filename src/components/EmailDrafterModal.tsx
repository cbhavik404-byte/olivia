import React, { useEffect, useState } from "react";
import {
  Mail,
  X,
  Sparkles,
  Copy,
  Check,
  ExternalLink,
  Notebook,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { getGeminiClient } from "../services/aiClient";
import { GEMINI_MODELS } from "../config/modelRegistry";

interface EmailDrafterModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialInstruction?: string;
  onSaveToNotepad?: (formattedDraft: string) => void;
}

const EMAIL_TONES = [
  { id: "professional", label: "Professional" },
  { id: "interview", label: "Interview / Job" },
  { id: "outreach", label: "Client Pitch" },
  { id: "warm", label: "Warm & Friendly" },
  { id: "followup", label: "Follow-Up" },
  { id: "direct", label: "Crisp & Direct" },
] as const;

const QUICK_TEMPLATES = [
  {
    label: "Google / Tech Interview",
    tone: "interview",
    prompt:
      "Write a confident follow-up email after discussing my AI assistant project (NEXA), highlighting multi-persona voice orchestration, persistent memory, and automation.",
  },
  {
    label: "Client Pitch",
    tone: "outreach",
    prompt:
      "Draft a crisp outreach email offering custom AI automation and smart web assistant workflows for their business, asking for a quick 15-minute demo call.",
  },
  {
    label: "College / Professor",
    tone: "professional",
    prompt:
      "Write a polite, clear email to my faculty/coordinator requesting approval and scheduling for my AI showcase / college project demo.",
  },
  {
    label: "Quick Follow-Up",
    tone: "followup",
    prompt:
      "Write a polite, brief follow-up email checking in on our earlier conversation and sharing availability for next steps.",
  },
];

export default function EmailDrafterModal({
  isOpen,
  onClose,
  initialInstruction = "",
  onSaveToNotepad,
}: EmailDrafterModalProps) {
  const [toEmail, setToEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [tone, setTone] = useState<string>("professional");
  const [instruction, setInstruction] = useState(initialInstruction);
  const [draftBody, setDraftBody] = useState("");
  const [isDrafting, setIsDrafting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [savedNotepad, setSavedNotepad] = useState(false);

  useEffect(() => {
    if (isOpen && initialInstruction && initialInstruction.trim()) {
      setInstruction(initialInstruction.trim());
    }
  }, [isOpen, initialInstruction]);

  if (!isOpen) return null;

  const handleDraftEmail = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const promptText = instruction.trim();
    if (!promptText) {
      setErrorMsg("Tell NEXA what email you want drafted first.");
      return;
    }

    setIsDrafting(true);
    setErrorMsg(null);
    setCopied(false);
    setSavedNotepad(false);

    try {
      const client = getGeminiClient();
      const toneLabel = EMAIL_TONES.find((t) => t.id === tone)?.label || "Professional";

      const res = await client.models.generateContent({
        model: GEMINI_MODELS.TEXT_FAST,
        contents: [
          {
            role: "user",
            parts: [
              {
                text: `You are NEXA's Email Architect. Draft a clean, ready-to-send email from Bhavik.

RECIPIENT: ${toEmail.trim() || "(not specified)"}
PREFERRED SUBJECT: ${subject.trim() || "(generate a crisp, relevant subject line)"}
TONE: ${toneLabel}
USER REQUEST / KEY POINTS:
${promptText}

Rules:
- Natural human phrasing—zero robotic AI clichés ("I hope this email finds you well" spam).
- Match Bhavik's request cleanly and concisely.
- Return STRICT JSON only:
{
  "subject": "Email Subject Line",
  "body": "Complete email body ready to send"
}`,
              },
            ],
          },
        ],
        config: {
          responseMimeType: "application/json",
          maxOutputTokens: 900,
        },
      });

      const rawText = String(res?.text || "").trim();
      let parsedSubject = subject.trim();
      let parsedBody = rawText;

      try {
        const parsed = JSON.parse(rawText);
        if (parsed?.subject && !subject.trim()) {
          parsedSubject = String(parsed.subject).trim();
        }
        if (parsed?.body) {
          parsedBody = String(parsed.body).trim();
        }
      } catch {
        // Fallback if model returned plain text
      }

      if (parsedSubject) setSubject(parsedSubject);
      setDraftBody(parsedBody);
    } catch (err: any) {
      setErrorMsg(err?.message || "Could not draft the email right now. Please try again.");
    } finally {
      setIsDrafting(false);
    }
  };

  const handleCopyFull = async () => {
    if (!draftBody.trim()) return;
    const full = `${subject.trim() ? `Subject: ${subject.trim()}\n\n` : ""}${draftBody.trim()}`;
    try {
      await navigator.clipboard.writeText(full);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  const handleSendToNotepad = () => {
    if (!draftBody.trim() || !onSaveToNotepad) return;
    const formatted = `${toEmail.trim() ? `To: ${toEmail.trim()}\n` : ""}${
      subject.trim() ? `Subject: ${subject.trim()}\n\n` : ""
    }${draftBody.trim()}`;
    onSaveToNotepad(formatted);
    setSavedNotepad(true);
    setTimeout(() => setSavedNotepad(false), 2000);
  };

  const mailtoHref = `mailto:${encodeURIComponent(toEmail.trim())}?subject=${encodeURIComponent(
    subject.trim()
  )}&body=${encodeURIComponent(draftBody.trim())}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-5 overflow-y-auto">
      <div className="relative w-full max-w-2xl rounded-2xl bg-[#0B101D] border border-amber-500/35 shadow-[0_0_50px_rgba(245,158,11,0.18)] text-slate-100 overflow-hidden my-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-[#0F1627]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-400">
              <Mail size={18} />
            </div>
            <div>
              <h2 className="text-base font-bold text-white tracking-wide">AI Email Drafter</h2>
              <p className="text-xs text-slate-400">
                She can draft any email cleanly — edit, copy, or open directly in your mail app.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition-colors cursor-pointer"
            aria-label="Close Email Drafter"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleDraftEmail} className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
          {/* Quick Templates */}
          <div className="flex flex-wrap gap-1.5">
            {QUICK_TEMPLATES.map((tpl) => (
              <button
                key={tpl.label}
                type="button"
                onClick={() => {
                  setTone(tpl.tone);
                  setInstruction(tpl.prompt);
                  setErrorMsg(null);
                }}
                className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-amber-500/15 border border-slate-700/80 hover:border-amber-500/40 text-[11px] text-slate-300 hover:text-amber-200 transition-colors cursor-pointer"
              >
                {tpl.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-400 mb-1">
                To (optional)
              </label>
              <input
                type="text"
                value={toEmail}
                onChange={(e) => setToEmail(e.target.value)}
                placeholder="name@company.com"
                className="w-full px-3 py-2 rounded-xl bg-[#070B13] border border-slate-700 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-400 mb-1">
                Subject (auto-generated if blank)
              </label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g., Following up on NEXA AI demo"
                className="w-full px-3 py-2 rounded-xl bg-[#070B13] border border-slate-700 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
              />
            </div>
          </div>

          {/* Tone selector */}
          <div>
            <label className="block text-[11px] font-medium text-slate-400 mb-1.5">Tone</label>
            <div className="flex flex-wrap gap-1.5">
              {EMAIL_TONES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTone(t.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                    tone === t.id
                      ? "bg-amber-500 text-slate-950 border-amber-400 font-semibold"
                      : "bg-[#070B13] text-slate-300 border-slate-700 hover:border-slate-500"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Instruction Prompt */}
          <div>
            <label className="block text-[11px] font-medium text-slate-400 mb-1">
              What should this email say?
            </label>
            <textarea
              rows={3}
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              placeholder="e.g., Draft an email to the recruiter explaining my multi-persona AI assistant NEXA..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#070B13] border border-slate-700 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400 resize-y"
            />
          </div>

          {errorMsg && (
            <div className="px-3.5 py-2.5 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isDrafting}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-semibold text-xs shadow-[0_0_20px_rgba(245,158,11,0.3)] cursor-pointer"
            >
              {isDrafting ? (
                <>
                  <Loader2 size={15} className="animate-spin" />
                  Drafting...
                </>
              ) : draftBody ? (
                <>
                  <RefreshCw size={15} />
                  Regenerate Draft
                </>
              ) : (
                <>
                  <Sparkles size={15} />
                  Draft Email
                </>
              )}
            </button>
          </div>

          {/* Generated Draft Editor */}
          {draftBody && (
            <div className="pt-2 border-t border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-amber-300">Ready Draft (Editable)</span>
                <span className="text-[11px] text-slate-500">Edit freely before sending</span>
              </div>
              <textarea
                rows={8}
                value={draftBody}
                onChange={(e) => setDraftBody(e.target.value)}
                className="w-full px-3.5 py-3 rounded-xl bg-[#070B13] border border-slate-700 text-sm text-slate-100 leading-relaxed focus:outline-none focus:border-amber-400 resize-y"
              />
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyFull()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium cursor-pointer"
                >
                  {copied ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                  {copied ? "Copied!" : "Copy Draft"}
                </button>
                {onSaveToNotepad && (
                  <button
                    type="button"
                    onClick={handleSendToNotepad}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium cursor-pointer"
                  >
                    {savedNotepad ? (
                      <Check size={14} className="text-emerald-400" />
                    ) : (
                      <Notebook size={14} className="text-amber-300" />
                    )}
                    {savedNotepad ? "Saved to Notepad" : "Save to Notepad"}
                  </button>
                )}
                <a
                  href={mailtoHref}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs"
                >
                  <ExternalLink size={14} />
                  Open in Mail App
                </a>
              </div>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
