import React, { useEffect, useState } from "react";
import {
  X,
  Plus,
  Copy,
  Check,
  RefreshCw,
  RotateCcw,
  Ban,
  CheckCircle2,
  Trash2,
  Loader2,
  KeyRound,
  LogOut,
  MessageCircle,
  ExternalLink,
  AlertTriangle,
  Globe,
  Lock,
} from "lucide-react";
import {
  AccessEnforcementProofCheck,
  AccessInviteRecord,
  AppVisibilityMode,
  createOwnerInvite,
  deleteOwnerInvite,
  isDevPreviewOrigin,
  listOwnerInvitesWithVisibility,
  logoutAccess,
  regenerateOwnerInvite,
  resetOwnerInviteDevice,
  setOwnerAppVisibility,
  setOwnerInviteStatus,
  toPublicAppOrigin,
  updateOwnerPasscode,
  verifyOwnerAccessEnforcement,
} from "../services/accessService";

interface OwnerAccessModalProps {
  isOpen: boolean;
  onClose: () => void;
  appVisibility?: AppVisibilityMode;
  onVisibilityChange?: (visibility: AppVisibilityMode) => void;
}

export default function OwnerAccessModal({
  isOpen,
  onClose,
  appVisibility: initialVisibility = "private",
  onVisibilityChange,
}: OwnerAccessModalProps) {
  const [invites, setInvites] = useState<AccessInviteRecord[]>([]);
  const [appVisibility, setAppVisibility] = useState<AppVisibilityMode>(initialVisibility);
  const [isUpdatingVisibility, setIsUpdatingVisibility] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [recipientName, setRecipientName] = useState("");
  const [note, setNote] = useState("");
  const [durationChoice, setDurationChoice] = useState<string>("d:1");
  const [allowMultiDevice, setAllowMultiDevice] = useState<boolean>(false);
  const [targetView, setTargetView] = useState<string>("");
  const [isCreating, setIsCreating] = useState(false);
  const [latestLink, setLatestLink] = useState<{
    recipientName: string;
    inviteUrl: string;
    devTestUrl?: string | null;
    token: string;
    expiresAt: string | null;
    allowMultiDevice: boolean;
  } | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedPublicUrl, setCopiedPublicUrl] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const [isRunningProof, setIsRunningProof] = useState(false);
  const [proofResult, setProofResult] = useState<{
    ok: boolean;
    durationMs: number;
    checks: AccessEnforcementProofCheck[];
  } | null>(null);

  const [newPasscode, setNewPasscode] = useState("");
  const [passcodeMessage, setPasscodeMessage] = useState<string | null>(null);
  const [isUpdatingPasscode, setIsUpdatingPasscode] = useState(false);

  const publicSharedOrigin = toPublicAppOrigin();
  const onDevHost = isDevPreviewOrigin();

  useEffect(() => {
    setAppVisibility(initialVisibility);
  }, [initialVisibility]);

  const loadInvites = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const data = await listOwnerInvitesWithVisibility();
      setInvites(data.invites);
      setAppVisibility(data.appVisibility);
      onVisibilityChange?.(data.appVisibility);
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to load invite links.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      void loadInvites();
      const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
      return () => window.clearInterval(timer);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedName = recipientName.trim() || "Guest Access";
    setIsCreating(true);
    setErrorMsg(null);
    try {
      let expiresInMinutes: number | null = null;
      let expiresInDays: number | null = null;
      if (durationChoice.startsWith("m:")) {
        expiresInMinutes = Number(durationChoice.slice(2)) || null;
      } else if (durationChoice.startsWith("d:")) {
        expiresInDays = Number(durationChoice.slice(2)) || null;
      }
      const created = await createOwnerInvite({
        recipientName: resolvedName,
        note: note.trim(),
        allowMultiDevice,
        targetView: targetView.trim(),
        expiresInMinutes,
        expiresInDays,
      });
      setLatestLink({
        recipientName: created.invite.recipientName,
        inviteUrl: created.inviteUrl,
        devTestUrl: created.devTestUrl || null,
        token: created.token,
        expiresAt: created.invite.expiresAt,
        allowMultiDevice: created.invite.allowMultiDevice,
      });
      setInvites((prev) => [created.invite, ...prev]);
      setRecipientName("");
      setNote("");
      setCopiedUrl(false);
      setCopiedCode(false);
    } catch (err: any) {
      setErrorMsg(err?.message || "Could not create access link.");
    } finally {
      setIsCreating(false);
    }
  };

  const handleVisibilityToggle = async (target: AppVisibilityMode) => {
    if (target === appVisibility || isUpdatingVisibility) return;
    setIsUpdatingVisibility(true);
    setErrorMsg(null);
    try {
      const saved = await setOwnerAppVisibility(target);
      setAppVisibility(saved);
      onVisibilityChange?.(saved);
    } catch (err: any) {
      setErrorMsg(err?.message || "Could not update app visibility mode.");
    } finally {
      setIsUpdatingVisibility(false);
    }
  };

  const handleCopyPublicSharedUrl = async () => {
    if (!publicSharedOrigin) return;
    try {
      await navigator.clipboard.writeText(publicSharedOrigin);
      setCopiedPublicUrl(true);
      setTimeout(() => setCopiedPublicUrl(false), 2000);
    } catch {}
  };

  const handleCopyLatest = async () => {
    if (!latestLink) return;
    try {
      await navigator.clipboard.writeText(latestLink.inviteUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {}
  };

  const handleCopyCode = async () => {
    if (!latestLink) return;
    try {
      await navigator.clipboard.writeText(latestLink.token);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {}
  };

  const handleRegenerate = async (inv: AccessInviteRecord) => {
    setBusyId(inv.id);
    setErrorMsg(null);
    try {
      const res = await regenerateOwnerInvite(inv.id);
      setInvites((prev) => prev.map((x) => (x.id === inv.id ? res.invite : x)));
      setLatestLink({
        recipientName: res.invite.recipientName,
        inviteUrl: res.inviteUrl,
        devTestUrl: res.devTestUrl || null,
        token: res.token,
        expiresAt: res.invite.expiresAt,
        allowMultiDevice: res.invite.allowMultiDevice,
      });
      setCopiedUrl(false);
      setCopiedCode(false);
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to generate new link.");
    } finally {
      setBusyId(null);
    }
  };

  const handleRunProofTest = async () => {
    setIsRunningProof(true);
    setErrorMsg(null);
    try {
      const result = await verifyOwnerAccessEnforcement();
      setProofResult(result);
    } catch (err: any) {
      setErrorMsg(err?.message || "Could not run live verification test.");
    } finally {
      setIsRunningProof(false);
    }
  };

  const handleResetDevice = async (inv: AccessInviteRecord) => {
    setBusyId(inv.id);
    setErrorMsg(null);
    try {
      const updated = await resetOwnerInviteDevice(inv.id);
      setInvites((prev) => prev.map((x) => (x.id === inv.id ? updated : x)));
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to reset device lock.");
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleRevoke = async (inv: AccessInviteRecord) => {
    setBusyId(inv.id);
    setErrorMsg(null);
    try {
      const targetStatus = inv.status === "revoked" ? "active" : "revoked";
      const updated = await setOwnerInviteStatus(inv.id, targetStatus);
      setInvites((prev) => prev.map((x) => (x.id === inv.id ? updated : x)));
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to update license status.");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (inv: AccessInviteRecord) => {
    setBusyId(inv.id);
    setErrorMsg(null);
    try {
      await deleteOwnerInvite(inv.id);
      setInvites((prev) => prev.filter((x) => x.id !== inv.id));
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to delete link.");
    } finally {
      setBusyId(null);
    }
  };

  const handlePasscodeChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasscodeMessage(null);
    if (newPasscode.trim().length < 6) {
      setPasscodeMessage("Password must be at least 6 characters.");
      return;
    }
    setIsUpdatingPasscode(true);
    try {
      await updateOwnerPasscode(newPasscode.trim());
      setNewPasscode("");
      setPasscodeMessage("Owner password updated.");
    } catch (err: any) {
      setPasscodeMessage(err?.message || "Failed to update owner password.");
    } finally {
      setIsUpdatingPasscode(false);
    }
  };

  const totalBlocked = invites.reduce((acc, item) => acc + Number(item.blockedAttempts || 0), 0);
  const activeCount = invites.filter((item) => item.status === "active").length;

  const formatDateTime = (iso: string | null) => {
    if (!iso) return "Never";
    try {
      return new Date(iso).toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
    } catch {
      return iso;
    }
  };

  const formatRemaining = (iso: string | null) => {
    if (!iso) return null;
    const diffMs = Date.parse(iso) - nowMs;
    if (!Number.isFinite(diffMs)) return null;
    if (diffMs <= 0) return "Expired";
    const totalSec = Math.ceil(diffMs / 1000);
    if (totalSec < 60) return `${totalSec}s left`;
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    if (mins < 60) return `${mins}m ${secs}s left`;
    const hours = Math.floor(mins / 60);
    if (hours < 48) return `${hours}h ${mins % 60}m left`;
    const days = Math.floor(hours / 24);
    return `${days}d left`;
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="owner-access-modal-title"
      className="fixed inset-0 z-[1200] bg-black/75 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4"
    >
      <div className="w-full max-w-4xl max-h-[92vh] bg-[#0B101B] border border-slate-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden text-slate-100">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-800 bg-[#0F1626]">
          <div>
            <h2 id="owner-access-modal-title" className="text-lg font-semibold text-white">
              Owner Access &amp; Private Links
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
              {invites.length} Total Links · {activeCount} Locked Devices · {totalBlocked} Blocked Share Attempts
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadInvites()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw size={14} className={isLoading ? "animate-spin" : ""} />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => void logoutAccess()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-xs font-medium text-rose-200 whitespace-nowrap cursor-pointer"
            >
              <LogOut size={14} />
              Lock Session
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close access manager"
              className="p-2 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 sm:space-y-6">
          {/* App Access Mode Switch (Private Code Gate vs Public Open App) */}
          <div className="bg-[#0F1626] border border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-sm font-medium text-white flex items-center gap-2">
                {appVisibility === "public" ? (
                  <Globe size={16} className="text-emerald-400" />
                ) : (
                  <Lock size={16} className="text-amber-400" />
                )}
                App Access Mode:{" "}
                <span className={appVisibility === "public" ? "text-emerald-300" : "text-amber-300"}>
                  {appVisibility === "public" ? "Public Open Access" : "Private Code / 1-Device Lock"}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                {appVisibility === "public"
                  ? "Anyone opening your Shared URL (ais-pre-...) can use NEXA directly without a buyer code."
                  : "Visitors must enter your private access code or 1-device buyer link before NEXA unlocks."}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-1.5 bg-[#080C15] p-1 rounded-xl border border-slate-800 shrink-0">
              <button
                type="button"
                disabled={isUpdatingVisibility}
                onClick={() => void handleVisibilityToggle("private")}
                className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60 ${
                  appVisibility === "private"
                    ? "bg-amber-500 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <Lock size={13} />
                Private Lock
              </button>
              <button
                type="button"
                disabled={isUpdatingVisibility}
                onClick={() => void handleVisibilityToggle("public")}
                className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60 ${
                  appVisibility === "public"
                    ? "bg-emerald-500 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <Globe size={13} />
                Public Open
              </button>
            </div>
          </div>

          {onDevHost && publicSharedOrigin && (
            <div className="bg-amber-500/10 border border-amber-500/35 rounded-xl p-4 space-y-3 text-xs text-amber-100 leading-relaxed">
              <div className="flex items-start gap-2.5">
                <AlertTriangle size={16} className="text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold text-amber-300">Why Other Gmail Accounts Got 404 Page Not Found:</span>{" "}
                  Your editor preview (<span className="font-mono text-amber-200">ais-dev-...</span>) is locked by Google AI Studio to <span className="font-mono">cbhavik404@gmail.com</span> only — other Gmail accounts always see <span className="font-mono">aistudio.google.com/404</span> on <span className="font-mono">ais-dev</span> links even when Share = Public.
                  <br />
                  <span className="text-amber-200 font-medium">Fix:</span> Click <strong>Share → Anyone with the link</strong> in Google AI Studio so the public <span className="font-mono">ais-pre-...</span> app gets this update, open the Public Shared URL below as Owner, and send <span className="font-mono">ais-pre-...</span> links (or switch Public Open above).
                </div>
              </div>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={publicSharedOrigin}
                  onFocus={(e) => e.target.select()}
                  className="flex-1 px-3 py-2 rounded-lg bg-[#070B13] border border-amber-500/30 font-mono text-xs text-amber-200"
                />
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleCopyPublicSharedUrl()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium whitespace-nowrap cursor-pointer"
                  >
                    {copiedPublicUrl ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                    {copiedPublicUrl ? "Copied URL" : "Copy Public URL"}
                  </button>
                  <a
                    href={publicSharedOrigin}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs whitespace-nowrap"
                  >
                    <ExternalLink size={14} />
                    Open Public App (ais-pre)
                  </a>
                </div>
              </div>
            </div>
          )}

          {/* Create Access Link Form */}
          <form onSubmit={handleCreate} className="bg-[#0F1626] border border-slate-800 rounded-xl p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-medium text-white">
                Create Access Link
              </div>
              <div className="grid grid-cols-2 gap-1 bg-[#080C15] p-1 rounded-lg border border-slate-800">
                <button
                  type="button"
                  onClick={() => setAllowMultiDevice(true)}
                  className={`px-2.5 py-1.5 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    allowMultiDevice
                      ? "bg-emerald-500 text-slate-950"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  Every Device &amp; Email
                </button>
                <button
                  type="button"
                  onClick={() => setAllowMultiDevice(false)}
                  className={`px-2.5 py-1.5 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    !allowMultiDevice
                      ? "bg-amber-500 text-slate-950"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  1 Device Only
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <input
                type="text"
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                placeholder="Name or label (optional, e.g., WhatsApp Pass)"
                className="sm:col-span-4 px-3.5 py-2.5 rounded-lg bg-[#080C15] border border-slate-700 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
              />
              <select
                value={durationChoice}
                onChange={(e) => setDurationChoice(e.target.value)}
                aria-label="Access deadline"
                className="sm:col-span-4 px-3 py-2.5 rounded-lg bg-[#080C15] border border-slate-700 text-sm text-slate-200 focus:outline-none focus:border-amber-400"
              >
                <option value="m:1">1 Minute (Test)</option>
                <option value="m:5">5 Minutes</option>
                <option value="m:60">1 Hour</option>
                <option value="d:1">1 Day (24 Hours)</option>
                <option value="d:7">7 Days</option>
                <option value="d:30">30 Days</option>
                <option value="d:365">1 Year</option>
                <option value="">Lifetime Access</option>
              </select>
              <select
                value={targetView}
                onChange={(e) => setTargetView(e.target.value)}
                aria-label="Direct page when clicked"
                className="sm:col-span-4 px-3 py-2.5 rounded-lg bg-[#080C15] border border-slate-700 text-sm text-slate-200 focus:outline-none focus:border-amber-400"
              >
                <option value="">Last Page / Main App</option>
                <option value="briefings">Briefings & Research Loops</option>
                <option value="creation_studio">Creation Studio</option>
                <option value="study_board">Visual Study Board</option>
                <option value="news">News Intelligence</option>
                <option value="email_drafter">Email Drafter</option>
                <option value="lead_finder">Lead Finder</option>
                <option value="local_bridge">Local System Bridge</option>
                <option value="memory">Memory Center</option>
                <option value="settings">Settings</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-slate-400">
                {allowMultiDevice
                  ? "Works on every device & email and takes users straight back to their page even after closing the app, until the deadline."
                  : "Works on any Google/email account and locks to that 1st device — they can tap the link multiple times until the deadline, while forwarding to any other device is blocked."}
              </span>
              <button
                type="submit"
                disabled={isCreating}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-semibold text-xs whitespace-nowrap cursor-pointer"
              >
                {isCreating ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
                Generate Access Link
              </button>
            </div>
          </form>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          {/* One-Time Newly Generated Link Box */}
          {latestLink && (
            <div className="bg-emerald-950/30 border border-emerald-500/40 rounded-xl p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-emerald-300">
                  {latestLink.allowMultiDevice
                    ? `Multi-Device Access Link Ready for ${latestLink.recipientName}`
                    : `1-Device Private Link Ready for ${latestLink.recipientName}`}
                </div>
                <span className="text-[11px] text-slate-400 tabular-nums">
                  {latestLink.expiresAt
                    ? `Expires ${formatDateTime(latestLink.expiresAt)} (${formatRemaining(latestLink.expiresAt)})`
                    : latestLink.allowMultiDevice
                    ? "Lifetime · Works on every device & email"
                    : "Lifetime · Valid for 1 device only"}
                </span>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  readOnly
                  value={latestLink.inviteUrl}
                  onFocus={(e) => e.target.select()}
                  className="flex-1 px-3 py-2 rounded-lg bg-[#070B13] border border-slate-700 font-mono text-xs text-emerald-200"
                />
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleCopyLatest()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs whitespace-nowrap cursor-pointer"
                  >
                    {copiedUrl ? <Check size={14} /> : <Copy size={14} />}
                    {copiedUrl ? "Copied" : "Copy Link"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyCode()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium whitespace-nowrap cursor-pointer"
                  >
                    {copiedCode ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                    {copiedCode ? "Code Copied" : "Copy Code"}
                  </button>
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(
                      latestLink.allowMultiDevice
                        ? `Here is your NEXA AI access link (works across devices & emails until the deadline, code: ${latestLink.token}): ${latestLink.inviteUrl}`
                        : `Here is your private single-device access link for NEXA AI (code: ${latestLink.token} — locks to your first device): ${latestLink.inviteUrl}`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium whitespace-nowrap"
                  >
                    <MessageCircle size={14} />
                    WhatsApp
                  </a>
                  {latestLink.devTestUrl && (
                    <a
                      href={latestLink.devTestUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200 text-xs font-medium whitespace-nowrap"
                      title="Tests on ais-dev (works only on your cbhavik404@gmail.com account)"
                    >
                      <ExternalLink size={14} />
                      Test on Dev (My Account)
                    </a>
                  )}
                </div>
              </div>
              <div className="text-[11px] text-slate-400 font-mono truncate">
                Access Code: {latestLink.token}
              </div>
            </div>
          )}

          {/* License Directory */}
          <div className="border border-slate-800 rounded-xl overflow-hidden bg-[#0F1626]">
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Issued Access Links
              </span>
              <span className="text-xs text-slate-500 tabular-nums">
                {invites.length} entries
              </span>
            </div>

            {invites.length === 0 ? (
              <div className="px-6 py-10 text-center text-sm text-slate-400">
                No buyer links issued yet. Generate a private 1-device link above to grant access to someone.
              </div>
            ) : (
              <div className="divide-y divide-slate-800">
                {invites.map((inv) => {
                  const remainingText = formatRemaining(inv.expiresAt);
                  const isInviteExpired = Boolean(inv.expiresAt && Date.parse(inv.expiresAt) <= nowMs);
                  const statusText =
                    inv.status === "revoked"
                      ? "Revoked"
                      : isInviteExpired
                      ? "Expired"
                      : inv.allowMultiDevice
                      ? inv.status === "active"
                        ? "Active · Every Device & Email"
                        : "Ready · Every Device & Email"
                      : inv.status === "active"
                      ? "Active · Locked to 1 Device"
                      : "Waiting for 1st Device";
                  const statusColor =
                    inv.status === "revoked" || isInviteExpired
                      ? "text-rose-400"
                      : inv.status === "active"
                      ? "text-emerald-400"
                      : "text-amber-300";

                  return (
                    <div
                      key={inv.id}
                      className="px-4 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <span className="text-sm font-semibold text-white">
                            {inv.recipientName}
                          </span>
                          <span className={`text-xs font-medium ${statusColor}`}>
                            {statusText}
                          </span>
                          {remainingText && !isInviteExpired && inv.status !== "revoked" && (
                            <span className="text-[11px] font-mono text-sky-300 tabular-nums">
                              · {remainingText}
                            </span>
                          )}
                          {inv.blockedAttempts > 0 && (
                            <span className="text-xs font-semibold text-rose-400 tabular-nums">
                              · {inv.blockedAttempts} blocked share {inv.blockedAttempts === 1 ? "attempt" : "attempts"}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-400 tabular-nums">
                          {inv.boundDeviceLabel ? `Device: ${inv.boundDeviceLabel}` : "Not activated yet"}
                          {inv.note ? ` · ${inv.note}` : ""}
                          {` · Created ${formatDateTime(inv.createdAt)}`}
                          {inv.expiresAt ? ` · Expires ${formatDateTime(inv.expiresAt)}` : ""}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busyId === inv.id}
                          onClick={() => void handleResetDevice(inv)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 whitespace-nowrap cursor-pointer disabled:opacity-50"
                          title="Allow buyer to activate on a replacement device"
                        >
                          <RotateCcw size={13} />
                          Reset Device
                        </button>
                        <button
                          type="button"
                          disabled={busyId === inv.id}
                          onClick={() => void handleRegenerate(inv)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-amber-300 whitespace-nowrap cursor-pointer disabled:opacity-50"
                          title="Generate a fresh link (invalidates previous link)"
                        >
                          <RefreshCw size={13} />
                          New Link
                        </button>
                        <button
                          type="button"
                          disabled={busyId === inv.id}
                          onClick={() => void handleToggleRevoke(inv)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                            inv.status === "revoked"
                              ? "bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300"
                              : "bg-rose-500/15 hover:bg-rose-500/25 text-rose-300"
                          }`}
                        >
                          {inv.status === "revoked" ? <CheckCircle2 size={13} /> : <Ban size={13} />}
                          {inv.status === "revoked" ? "Restore" : "Revoke"}
                        </button>
                        <button
                          type="button"
                          disabled={busyId === inv.id}
                          onClick={() => void handleDelete(inv)}
                          aria-label={`Delete invite for ${inv.recipientName}`}
                          className="p-1.5 rounded-lg bg-slate-800/70 hover:bg-rose-500/25 text-slate-400 hover:text-rose-300 cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Live Lock & Auto-Expiry Verification Proof */}
          <div className="bg-[#0F1626] border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-white">
                  Live Single-Device Lock &amp; Auto-Expiry Proof
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Runs a real 2-second test in the server database verifying Device 1 activation, Device 2 share blocking, and automatic cutoff on expiry.
                </p>
              </div>
              <button
                type="button"
                disabled={isRunningProof}
                onClick={() => void handleRunProofTest()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-xs font-semibold text-sky-200 whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                {isRunningProof ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                {isRunningProof ? "Verifying (~2s)..." : "Run Live Proof Test"}
              </button>
            </div>
            {proofResult && (
              <div className="border border-slate-800 rounded-lg bg-[#080C15] divide-y divide-slate-800/80">
                {proofResult.checks.map((c) => (
                  <div key={c.step} className="px-3 py-2 flex items-start justify-between gap-3 text-xs">
                    <div>
                      <span className="font-medium text-slate-200">{c.step}</span>
                      <div className="text-[11px] text-slate-400 mt-0.5">{c.detail}</div>
                    </div>
                    <span className={`font-semibold shrink-0 ${c.passed ? "text-emerald-400" : "text-rose-400"}`}>
                      {c.passed ? "PASS" : "FAIL"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Owner Password Update */}
          <form onSubmit={handlePasscodeChange} className="bg-[#0F1626] border border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <KeyRound size={16} className="text-amber-400 shrink-0" />
              <div>
                <div className="text-xs font-semibold text-white">Change Owner Password</div>
                {passcodeMessage && (
                  <div className="text-xs text-emerald-300 mt-0.5">{passcodeMessage}</div>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="password"
                value={newPasscode}
                onChange={(e) => setNewPasscode(e.target.value)}
                placeholder="New password (min 6 chars)"
                className="px-3 py-2 rounded-lg bg-[#080C15] border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
              />
              <button
                type="submit"
                disabled={isUpdatingPasscode}
                className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                {isUpdatingPasscode ? "Saving..." : "Update"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
