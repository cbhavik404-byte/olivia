import React, { useState, useEffect, useCallback } from "react";
import {
  X,
  Sun,
  Moon,
  Compass,
  Play,
  Pause,
  Trash2,
  Plus,
  RefreshCw,
  ExternalLink,
  Volume2,
  CheckCircle2,
  Loader2,
} from "lucide-react";
import { BriefingWindowType, CognitiveBriefing, ResearchLoop } from "../types";
import {
  buildLocalHabitSummary,
  createResearchLoop,
  deleteResearchLoop,
  dismissCognitiveBriefing,
  fetchCognitiveBriefings,
  fetchResearchLoops,
  generateCognitiveBriefing,
  runResearchLoopNow,
  updateResearchLoop,
} from "../services/cognitiveService";

interface CognitiveBriefingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: "briefings" | "research";
  gmailSummary?: string | null;
  onSpeakBriefing?: (text: string) => void;
}

export default function CognitiveBriefingsModal({
  isOpen,
  onClose,
  initialTab = "briefings",
  gmailSummary = null,
  onSpeakBriefing,
}: CognitiveBriefingsModalProps) {
  const [activeTab, setActiveTab] = useState<"briefings" | "research">(initialTab);
  const [briefings, setBriefings] = useState<CognitiveBriefing[]>([]);
  const [selectedBriefingId, setSelectedBriefingId] = useState<string | null>(null);
  const [activeWindow, setActiveWindow] = useState<"morning" | "evening" | null>(null);
  const [dueNeeded, setDueNeeded] = useState(false);
  const [isLoadingBriefings, setIsLoadingBriefings] = useState(false);
  const [isGeneratingBriefing, setIsGeneratingBriefing] = useState(false);

  const [loops, setLoops] = useState<ResearchLoop[]>([]);
  const [isLoadingLoops, setIsLoadingLoops] = useState(false);
  const [runningLoopId, setRunningLoopId] = useState<string | null>(null);
  const [newTopic, setNewTopic] = useState("");
  const [newObjective, setNewObjective] = useState("");
  const [newInterval, setNewInterval] = useState<number>(180);
  const [autoArchive, setAutoArchive] = useState(true);
  const [isCreatingLoop, setIsCreatingLoop] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const loadAll = useCallback(async () => {
    setErrorMsg(null);
    setIsLoadingBriefings(true);
    setIsLoadingLoops(true);
    try {
      const [briefRes, loopList] = await Promise.all([
        fetchCognitiveBriefings(),
        fetchResearchLoops(),
      ]);
      setBriefings(briefRes.briefings);
      setActiveWindow(briefRes.activeWindow);
      setDueNeeded(briefRes.dueBriefingNeeded);
      if (briefRes.briefings.length > 0) {
        setSelectedBriefingId((prev) =>
          prev && briefRes.briefings.some((b) => b.id === prev) ? prev : briefRes.briefings[0].id
        );
      }
      setLoops(loopList);
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to load briefings and research loops");
    } finally {
      setIsLoadingBriefings(false);
      setIsLoadingLoops(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      void loadAll();
    }
  }, [isOpen, loadAll]);

  const handleGenerateBriefing = async (windowType: BriefingWindowType) => {
    setErrorMsg(null);
    setNoticeMsg(null);
    setIsGeneratingBriefing(true);
    try {
      const created = await generateCognitiveBriefing({
        windowType,
        habitSummary: buildLocalHabitSummary(),
        gmailSummary: gmailSummary || "",
      });
      setBriefings((prev) => [created, ...prev]);
      setSelectedBriefingId(created.id);
      setDueNeeded(false);
      setNoticeMsg(`Generated ${windowType} briefing.`);
    } catch (err: any) {
      setErrorMsg(err?.message || "Briefing generation failed");
    } finally {
      setIsGeneratingBriefing(false);
    }
  };

  const handleDismissBriefing = async (id: string) => {
    await dismissCognitiveBriefing(id).catch(() => {});
    setBriefings((prev) => prev.map((b) => (b.id === id ? { ...b, dismissed: true } : b)));
  };

  const handleCreateLoop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTopic.trim()) return;
    setErrorMsg(null);
    setNoticeMsg(null);
    setIsCreatingLoop(true);
    try {
      const res = await createResearchLoop({
        topic: newTopic.trim(),
        objective: newObjective.trim(),
        intervalMinutes: newInterval,
        autoArchiveToMemory: autoArchive,
        runImmediately: true,
      });
      setLoops((prev) => [res.loop, ...prev.filter((l) => l.id !== res.loop.id)]);
      setNewTopic("");
      setNewObjective("");
      setNoticeMsg(
        res.runWarning
          ? `Loop scheduled (${res.runWarning})`
          : "Autonomous research loop created and initial research run completed."
      );
      window.dispatchEvent(new CustomEvent("nexa-memory-changed"));
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to create research loop");
    } finally {
      setIsCreatingLoop(false);
    }
  };

  const handleRunLoopNow = async (id: string) => {
    setErrorMsg(null);
    setNoticeMsg(null);
    setRunningLoopId(id);
    try {
      const res = await runResearchLoopNow(id);
      setLoops((prev) => prev.map((l) => (l.id === res.loop.id ? res.loop : l)));
      setNoticeMsg(`Research run complete: ${res.finding.headline}`);
      window.dispatchEvent(new CustomEvent("nexa-memory-changed"));
    } catch (err: any) {
      setErrorMsg(err?.message || "Research execution failed");
    } finally {
      setRunningLoopId(null);
    }
  };

  const handleToggleLoop = async (loop: ResearchLoop) => {
    const nextStatus = loop.status === "paused" ? "active" : "paused";
    try {
      const updated = await updateResearchLoop(loop.id, { status: nextStatus });
      setLoops((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to update loop");
    }
  };

  const handleDeleteLoop = async (id: string) => {
    try {
      await deleteResearchLoop(id);
      setLoops((prev) => prev.filter((l) => l.id !== id));
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to delete loop");
    }
  };

  if (!isOpen) return null;

  const selectedBriefing = briefings.find((b) => b.id === selectedBriefingId) || briefings[0] || null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-md">
      <div className="w-full max-w-5xl h-[88vh] flex flex-col bg-[#0B0F17] border border-slate-800 rounded-2xl shadow-2xl overflow-hidden text-slate-100">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 border-b border-slate-800 bg-slate-950/60">
          <div className="flex items-center gap-4 min-w-0">
            <h2 className="text-lg font-semibold text-white whitespace-nowrap shrink-0">
              Cognitive Briefings & Research
            </h2>
            <div className="flex items-center gap-1 p-1 bg-slate-900 rounded-lg border border-slate-800">
              <button
                type="button"
                onClick={() => setActiveTab("briefings")}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === "briefings"
                    ? "bg-slate-800 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Morning & Evening Briefings
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("research")}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === "research"
                    ? "bg-slate-800 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Autonomous Research Loops ({loops.length})
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={loadAll}
              className="p-2 rounded-lg border border-slate-800 bg-slate-900 text-slate-400 hover:text-white cursor-pointer"
              title="Refresh data"
            >
              <RefreshCw size={16} className={isLoadingBriefings || isLoadingLoops ? "animate-spin" : ""} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg border border-slate-800 bg-slate-900 text-slate-400 hover:text-white cursor-pointer"
              aria-label="Close briefings modal"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {(errorMsg || noticeMsg) && (
          <div
            className={`px-5 py-2.5 text-xs border-b ${
              errorMsg
                ? "bg-rose-950/40 border-rose-900/50 text-rose-200"
                : "bg-emerald-950/40 border-emerald-900/50 text-emerald-200"
            }`}
          >
            {errorMsg || noticeMsg}
          </div>
        )}

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {activeTab === "briefings" ? (
            <div className="space-y-6">
              {/* Generate Controls */}
              <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-800">
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    Proactive Daily Architecture Briefings
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Synthesizes active project memories, unresolved open threads, autonomous research findings, and habits.
                    {dueNeeded && activeWindow ? ` Current ${activeWindow} window check-in is ready to generate.` : ""}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isGeneratingBriefing}
                    onClick={() => handleGenerateBriefing("morning")}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-medium text-amber-300 whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    <Sun size={14} />
                    <span>Generate Morning</span>
                  </button>
                  <button
                    type="button"
                    disabled={isGeneratingBriefing}
                    onClick={() => handleGenerateBriefing("evening")}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-medium text-indigo-300 whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    <Moon size={14} />
                    <span>Generate Evening</span>
                  </button>
                  <button
                    type="button"
                    disabled={isGeneratingBriefing}
                    onClick={() => handleGenerateBriefing("on_demand")}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    {isGeneratingBriefing ? <Loader2 size={14} className="animate-spin" /> : <Compass size={14} />}
                    <span>Generate Now</span>
                  </button>
                </div>
              </div>

              {briefings.length === 0 ? (
                <div className="p-10 text-center border border-slate-800 rounded-xl bg-slate-900/30">
                  <p className="text-sm font-medium text-slate-200">No cognitive briefings generated yet</p>
                  <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
                    Generate a Morning or Evening briefing above to synthesize your active projects, research takeaways, and daily habits into one actionable plan.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  {/* Left Sidebar: Briefing History */}
                  <div className="lg:col-span-4 space-y-2">
                    <div className="text-xs font-medium text-slate-400 mb-2">Recent Briefings</div>
                    {briefings.map((b) => {
                      const active = selectedBriefing?.id === b.id;
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => setSelectedBriefingId(b.id)}
                          className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                            active
                              ? "bg-slate-900 border-cyan-500/50 text-white"
                              : "bg-slate-950/60 border-slate-800/80 text-slate-300 hover:border-slate-700"
                          }`}
                        >
                          <div className="text-xs font-semibold truncate">{b.title}</div>
                          <div className="flex items-center gap-2 text-[11px] text-slate-400 mt-1 tabular-nums">
                            <span className="capitalize">{b.windowType.replace("_", " ")}</span>
                            <span aria-hidden="true">·</span>
                            <span>{b.briefingDate}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Right Main Briefing Readout */}
                  {selectedBriefing && (
                    <div className="lg:col-span-8 p-5 rounded-xl border border-slate-800 bg-slate-900/40 space-y-5">
                      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-800">
                        <div>
                          <div className="flex items-center gap-2 text-xs text-slate-400 tabular-nums mb-1">
                            <span className="capitalize">{selectedBriefing.windowType.replace("_", " ")} Briefing</span>
                            <span aria-hidden="true">·</span>
                            <span>{new Date(selectedBriefing.createdAt).toLocaleString()}</span>
                            {selectedBriefing.modelUsed && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono">{selectedBriefing.modelUsed}</span>
                              </>
                            )}
                          </div>
                          <h4 className="text-base font-semibold text-white">{selectedBriefing.title}</h4>
                        </div>
                        <div className="flex items-center gap-2">
                          {onSpeakBriefing && (
                            <button
                              type="button"
                              onClick={() =>
                                onSpeakBriefing(
                                  `${selectedBriefing.title}. ${selectedBriefing.executiveSummary} Top priorities: ${selectedBriefing.priorities.join(". ")}`
                                )
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs text-cyan-300 cursor-pointer"
                            >
                              <Volume2 size={14} />
                              <span>Read Aloud</span>
                            </button>
                          )}
                          {!selectedBriefing.dismissed && (
                            <button
                              type="button"
                              onClick={() => handleDismissBriefing(selectedBriefing.id)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs text-slate-300 cursor-pointer"
                            >
                              <CheckCircle2 size={14} />
                              <span>Acknowledge</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <p className="text-sm text-slate-200 leading-relaxed">
                        {selectedBriefing.executiveSummary}
                      </p>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
                        <div>
                          <h5 className="text-xs font-semibold text-slate-300 mb-2">Priorities</h5>
                          <ul className="space-y-1.5 text-xs text-slate-300">
                            {selectedBriefing.priorities.length > 0
                              ? selectedBriefing.priorities.map((p, i) => <li key={i}>• {p}</li>)
                              : <li className="text-slate-500">No urgent priorities flagged.</li>}
                          </ul>
                        </div>
                        <div>
                          <h5 className="text-xs font-semibold text-slate-300 mb-2">Suggested Next Actions</h5>
                          <ul className="space-y-1.5 text-xs text-slate-300">
                            {selectedBriefing.suggestedActions.length > 0
                              ? selectedBriefing.suggestedActions.map((a, i) => <li key={i}>• {a}</li>)
                              : <li className="text-slate-500">Continue current engineering focus.</li>}
                          </ul>
                        </div>
                        {selectedBriefing.projectHighlights.length > 0 && (
                          <div>
                            <h5 className="text-xs font-semibold text-slate-300 mb-2">Project Context</h5>
                            <ul className="space-y-1.5 text-xs text-slate-300">
                              {selectedBriefing.projectHighlights.map((h, i) => <li key={i}>• {h}</li>)}
                            </ul>
                          </div>
                        )}
                        {selectedBriefing.researchHighlights.length > 0 && (
                          <div>
                            <h5 className="text-xs font-semibold text-slate-300 mb-2">Research Loop Insights</h5>
                            <ul className="space-y-1.5 text-xs text-slate-300">
                              {selectedBriefing.researchHighlights.map((r, i) => <li key={i}>• {r}</li>)}
                            </ul>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-6">
              {/* Create New Background Autonomous Research Loop */}
              <form
                onSubmit={handleCreateLoop}
                className="p-4 rounded-xl border border-slate-800 bg-slate-900/40 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-white">
                    New Background Autonomous Research Loop
                  </h3>
                  <span className="text-xs text-slate-400">
                    Runs autonomously on schedule and archives findings into Semantic Vector Memory
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                  <input
                    type="text"
                    required
                    value={newTopic}
                    onChange={(e) => setNewTopic(e.target.value)}
                    placeholder="Topic (e.g., Hybrid Vector Indexing in SQLite & PostgreSQL)"
                    className="md:col-span-5 px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500/60"
                  />
                  <input
                    type="text"
                    value={newObjective}
                    onChange={(e) => setNewObjective(e.target.value)}
                    placeholder="Architectural objective (optional)"
                    className="md:col-span-4 px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500/60"
                  />
                  <select
                    value={newInterval}
                    onChange={(e) => setNewInterval(Number(e.target.value))}
                    aria-label="Research loop cadence"
                    className="md:col-span-3 px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-cyan-500/60"
                  >
                    <option value={30}>Every 30 Minutes</option>
                    <option value={60}>Every 1 Hour</option>
                    <option value={180}>Every 3 Hours</option>
                    <option value={360}>Every 6 Hours</option>
                    <option value={1440}>Every 24 Hours</option>
                  </select>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoArchive}
                      onChange={(e) => setAutoArchive(e.target.checked)}
                      className="rounded border-slate-700 bg-slate-950"
                    />
                    <span>Automatically index findings into Semantic Vector Long-Term Memory</span>
                  </label>
                  <button
                    type="submit"
                    disabled={isCreatingLoop || !newTopic.trim()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    {isCreatingLoop ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                    <span>Create & Run Initial Pass</span>
                  </button>
                </div>
              </form>

              {/* Existing Research Loops */}
              {loops.length === 0 ? (
                <div className="p-10 text-center border border-slate-800 rounded-xl bg-slate-900/30">
                  <p className="text-sm font-medium text-slate-200">No autonomous research loops configured</p>
                  <p className="text-xs text-slate-400 mt-1">
                    Add a technical or product research topic above so NEXA investigates updates in the background and saves breakthroughs to memory.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {loops.map((loop) => (
                    <div
                      key={loop.id}
                      className="p-4 rounded-xl border border-slate-800 bg-slate-900/35 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h4 className="text-sm font-semibold text-white">{loop.topic}</h4>
                          {loop.objective && (
                            <p className="text-xs text-slate-300 mt-0.5">{loop.objective}</p>
                          )}
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400 mt-1.5 tabular-nums">
                            <span
                              className={
                                loop.status === "active"
                                  ? "text-emerald-400"
                                  : loop.status === "running"
                                  ? "text-cyan-300"
                                  : loop.status === "error"
                                  ? "text-rose-400"
                                  : "text-amber-300"
                              }
                            >
                              Status: {loop.status}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>Every {loop.intervalMinutes}m</span>
                            <span aria-hidden="true">·</span>
                            <span>{loop.runCount} runs</span>
                            {loop.nextRunAt && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>Next: {new Date(loop.nextRunAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                              </>
                            )}
                          </div>
                          {loop.lastError && (
                            <p className="text-xs text-rose-300 mt-1">{loop.lastError}</p>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={runningLoopId === loop.id}
                            onClick={() => handleRunLoopNow(loop.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-medium text-cyan-300 cursor-pointer disabled:opacity-50"
                          >
                            {runningLoopId === loop.id ? (
                              <Loader2 size={13} className="animate-spin" />
                            ) : (
                              <Play size={13} />
                            )}
                            <span>Run Now</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleLoop(loop)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs text-slate-300 cursor-pointer"
                          >
                            {loop.status === "paused" ? <Play size={13} /> : <Pause size={13} />}
                            <span>{loop.status === "paused" ? "Resume" : "Pause"}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteLoop(loop.id)}
                            className="p-2 rounded-lg border border-slate-800 bg-slate-900 text-slate-400 hover:text-rose-400 cursor-pointer"
                            title="Delete research loop"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>

                      {Array.isArray(loop.findings) && loop.findings.length > 0 && (
                        <div className="pt-3 border-t border-slate-800 space-y-3">
                          {loop.findings.slice(0, 3).map((finding) => (
                            <div key={finding.id} className="space-y-1.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-slate-100">{finding.headline}</span>
                                <span className="text-[11px] text-slate-500 tabular-nums">
                                  {new Date(finding.createdAt).toLocaleString()}
                                  {finding.savedMemoryId ? " · Indexed in Vector Memory" : ""}
                                </span>
                              </div>
                              <p className="text-xs text-slate-300 leading-relaxed">{finding.synthesis}</p>
                              {finding.architectureTakeaways.length > 0 && (
                                <ul className="space-y-0.5 text-xs text-slate-400">
                                  {finding.architectureTakeaways.map((tk, i) => (
                                    <li key={i}>• {tk}</li>
                                  ))}
                                </ul>
                              )}
                              {finding.sources.length > 0 && (
                                <div className="flex flex-wrap items-center gap-3 pt-1">
                                  {finding.sources.map((src, i) => (
                                    <a
                                      key={i}
                                      href={src.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 text-[11px] text-cyan-400 hover:underline"
                                    >
                                      <ExternalLink size={11} />
                                      <span className="truncate max-w-[200px]">{src.title}</span>
                                    </a>
                                  ))}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
