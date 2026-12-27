import React, { useState } from "react";
import {
  ShieldAlert,
  Lock,
  Phone,
  Mail,
  Instagram,
  Copy,
  Check,
  KeyRound,
  Link2,
  ExternalLink,
  MessageCircle,
  Loader2,
  Eye,
  EyeOff,
  X,
} from "lucide-react";
import {
  AccessDenialReason,
  AccessStatusResponse,
  DEFAULT_OWNER_CONTACT,
  OwnerContactInfo,
  loginAsOwner,
  redeemInviteToken,
  setupOwnerPasscode,
} from "../services/accessService";

interface AccessGateModalProps {
  reason: AccessDenialReason;
  message?: string;
  needsOwnerSetup: boolean;
  contact?: OwnerContactInfo;
  isProcessingAutoInvite?: boolean;
  initialTab?: "purchase" | "redeem" | "owner";
  onClose?: () => void;
  onAuthorized: (status: AccessStatusResponse) => void;
}

export default function AccessGateModal({
  reason,
  message,
  needsOwnerSetup,
  contact = DEFAULT_OWNER_CONTACT,
  isProcessingAutoInvite = false,
  initialTab,
  onClose,
  onAuthorized,
}: AccessGateModalProps) {
  const [activeTab, setActiveTab] = useState<"purchase" | "redeem" | "owner">(
    initialTab ||
      (needsOwnerSetup
        ? "owner"
        : reason === "invalid_link" ||
          reason === "expired" ||
          reason === "revoked" ||
          reason === "shared_blocked"
        ? "redeem"
        : "owner")
  );
  const [inviteInput, setInviteInput] = useState("");
  const [passcode, setPasscode] = useState("");
  const [confirmPasscode, setConfirmPasscode] = useState("");
  const [showPasscode, setShowPasscode] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<"phone" | "email" | "instagram" | null>(null);

  const isShareBlocked = reason === "shared_blocked";
  const isRevoked = reason === "revoked";
  const isExpired = reason === "expired";
  const isInvalidLink = reason === "invalid_link";

  const copyValue = async (field: "phone" | "email" | "instagram", value: string) => {
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(value);
      }
      setCopiedField(field);
      setTimeout(() => setCopiedField((prev) => (prev === field ? null : prev)), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleRedeemSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteInput.trim()) {
      setFormError("Paste your private invite link or access code first.");
      return;
    }
    setFormError(null);
    setIsSubmitting(true);
    try {
      const nextStatus = await redeemInviteToken(inviteInput);
      onAuthorized(nextStatus);
    } catch (err: any) {
      setFormError(err?.message || "This link could not be activated on this device.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOwnerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (needsOwnerSetup) {
      if (passcode.trim().length < 6) {
        setFormError("Owner password must be at least 6 characters.");
        return;
      }
      if (passcode !== confirmPasscode) {
        setFormError("Passwords do not match.");
        return;
      }
      setIsSubmitting(true);
      try {
        const nextStatus = await setupOwnerPasscode(passcode);
        onAuthorized(nextStatus);
      } catch (err: any) {
        setFormError(err?.message || "Failed to save owner password.");
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (!passcode.trim()) {
      setFormError("Enter your owner password.");
      return;
    }
    setIsSubmitting(true);
    try {
      const nextStatus = await loginAsOwner(passcode);
      onAuthorized(nextStatus);
    } catch (err: any) {
      setFormError(err?.message || "Incorrect owner password.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const headline = isShareBlocked
    ? "Link Locked to Another Device"
    : isRevoked
    ? "Access Revoked by Owner"
    : isExpired
    ? "Access Pass Expired"
    : isInvalidLink
    ? "Invalid Access Link"
    : "Private Single-Device Access";

  const description =
    message ||
    (isShareBlocked
      ? "This NEXA link is locked to the original device and cannot be forwarded to another phone or computer. If this is the same device, open it in your original browser or ask Bhavik to reset the device lock."
      : isRevoked
      ? "Your access to NEXA has been disabled by the owner. Contact Bhavik below if you need assistance or a new license."
      : isExpired
      ? "Your temporary NEXA pass has ended. Contact Bhavik below to renew access on your device."
      : "NEXA is private software licensed strictly for one person per device. To get your personal access link, contact Bhavik directly.");

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="nexa-access-gate-title"
      className="fixed inset-0 z-[2000] bg-[#060911] text-slate-100 flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
    >
      <div className="w-full max-w-xl bg-[#0D1322] border border-slate-800 rounded-2xl shadow-2xl overflow-hidden my-auto">
        {/* Top Notice Header */}
        <div
          className={`px-4 sm:px-6 py-4 sm:py-5 border-b border-slate-800 ${
            isShareBlocked || isRevoked
              ? "bg-rose-950/35"
              : "bg-slate-900/70"
          }`}
        >
          <div className="flex items-start gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                isShareBlocked || isRevoked
                  ? "bg-rose-500/15 border-rose-500/40 text-rose-300"
                  : "bg-amber-500/15 border-amber-500/40 text-amber-300"
              }`}
            >
              {isShareBlocked || isRevoked ? <ShieldAlert size={20} /> : <Lock size={20} />}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-medium text-slate-400">
                NEXA AI · Private 1-Device License
              </div>
              <h1
                id="nexa-access-gate-title"
                className="text-lg sm:text-xl font-semibold text-white tracking-tight mt-0.5"
              >
                {headline}
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed mt-1.5">
                {description}
              </p>
            </div>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close access modal"
                className="p-2 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white shrink-0 cursor-pointer"
              >
                <X size={18} />
              </button>
            )}
          </div>
        </div>

        {isProcessingAutoInvite ? (
          <div className="px-6 py-10 flex flex-col items-center justify-center text-center gap-3">
            <Loader2 size={24} className="animate-spin text-amber-400" />
            <div className="text-sm font-medium text-slate-200">
              Verifying your private invite link on this device...
            </div>
          </div>
        ) : (
          <div className="p-4 sm:p-6 space-y-4 sm:space-y-5">
            {/* Navigation Tabs */}
            <div className="grid grid-cols-3 gap-1.5 bg-[#080C16] p-1 rounded-xl border border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setActiveTab("purchase");
                  setFormError(null);
                }}
                className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === "purchase"
                    ? "bg-amber-500 text-slate-950"
                    : "text-slate-400 hover:text-white hover:bg-slate-800/60"
                }`}
              >
                Buy Access
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab("redeem");
                  setFormError(null);
                }}
                className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === "redeem"
                    ? "bg-amber-500 text-slate-950"
                    : "text-slate-400 hover:text-white hover:bg-slate-800/60"
                }`}
              >
                Enter Code / Link
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab("owner");
                  setFormError(null);
                }}
                className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === "owner"
                    ? "bg-amber-500 text-slate-950"
                    : "text-slate-400 hover:text-white hover:bg-slate-800/60"
                }`}
              >
                {needsOwnerSetup ? "Owner Setup" : "Owner Login"}
              </button>
            </div>

            {activeTab === "purchase" && (
              <div className="space-y-4">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Contact {contact.ownerName} to Purchase Your 1-Device Access
                </div>

                {/* Single clean contact directory table (flat elevation, no nested cards) */}
                <div className="border border-slate-800 rounded-xl divide-y divide-slate-800 bg-[#080C16]">
                  {/* Phone */}
                  <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                    <div className="flex items-center gap-3 min-w-0">
                      <Phone size={18} className="text-emerald-400 shrink-0" />
                      <div>
                        <div className="text-xs text-slate-400">Phone &amp; WhatsApp</div>
                        <a
                          href={`tel:${contact.phone}`}
                          className="text-sm font-mono font-semibold text-white hover:text-amber-300 tabular-nums"
                        >
                          {contact.phone}
                        </a>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <a
                        href={`https://wa.me/${(() => {
                          const digits = contact.phone.replace(/\D/g, "");
                          return /^[6-9]\d{9}$/.test(digits) ? `91${digits}` : digits;
                        })()}?text=${encodeURIComponent("Hi Bhavik, I want to buy single-device access for NEXA AI.")}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-xs font-medium whitespace-nowrap"
                      >
                        <MessageCircle size={14} />
                        WhatsApp
                      </a>
                      <button
                        type="button"
                        onClick={() => copyValue("phone", contact.phone)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium whitespace-nowrap cursor-pointer"
                      >
                        {copiedField === "phone" ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                        {copiedField === "phone" ? "Copied" : "Copy"}
                      </button>
                    </div>
                  </div>

                  {/* Email */}
                  <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                    <div className="flex items-center gap-3 min-w-0">
                      <Mail size={18} className="text-amber-400 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs text-slate-400">Email</div>
                        <a
                          href={`mailto:${contact.email}?subject=${encodeURIComponent("NEXA AI Private Access Request")}`}
                          className="text-sm font-medium text-white hover:text-amber-300 break-all"
                        >
                          {contact.email}
                        </a>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <a
                        href={`mailto:${contact.email}?subject=${encodeURIComponent("NEXA AI Private Access Request")}`}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-xs font-medium whitespace-nowrap"
                      >
                        <ExternalLink size={14} />
                        Email
                      </a>
                      <button
                        type="button"
                        onClick={() => copyValue("email", contact.email)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium whitespace-nowrap cursor-pointer"
                      >
                        {copiedField === "email" ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                        {copiedField === "email" ? "Copied" : "Copy"}
                      </button>
                    </div>
                  </div>

                  {/* Instagram */}
                  <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                    <div className="flex items-center gap-3 min-w-0">
                      <Instagram size={18} className="text-pink-400 shrink-0" />
                      <div>
                        <div className="text-xs text-slate-400">Instagram</div>
                        <a
                          href={contact.instagramUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sm font-medium text-white hover:text-pink-300"
                        >
                          {contact.instagramHandle}
                        </a>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <a
                        href={contact.instagramUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-pink-500/15 hover:bg-pink-500/25 text-pink-300 border border-pink-500/30 text-xs font-medium whitespace-nowrap"
                      >
                        <ExternalLink size={14} />
                        Open Profile
                      </a>
                      <button
                        type="button"
                        onClick={() => copyValue("instagram", contact.instagramHandle)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium whitespace-nowrap cursor-pointer"
                      >
                        {copiedField === "instagram" ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                        {copiedField === "instagram" ? "Copied" : "Copy"}
                      </button>
                    </div>
                  </div>
                </div>

                <p className="text-xs text-slate-400 leading-relaxed">
                  Each purchase unlocks one private access link that locks permanently to the first device that opens it. Forwarding a link to another phone or laptop is blocked automatically.
                </p>
              </div>
            )}

            {activeTab === "redeem" && (
              <form onSubmit={handleRedeemSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="nexa-invite-input"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    Access Code or Private Invite Link
                  </label>
                  <div className="relative">
                    <Link2
                      size={16}
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500"
                    />
                    <input
                      id="nexa-invite-input"
                      type="text"
                      value={inviteInput}
                      onChange={(e) => setInviteInput(e.target.value)}
                      placeholder="Paste code (nxl_...) or shared link (https://ais-pre-.../?invite=nxl_...)"
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#080C16] border border-slate-700 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <p className="text-xs text-slate-400 mt-1.5">
                    Entering your code or opening your shared link unlocks NEXA permanently on this device.
                  </p>
                </div>

                {formError && (
                  <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200">
                    {formError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-semibold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  {isSubmitting ? <Loader2 size={16} className="animate-spin" /> : <KeyRound size={16} />}
                  Activate Access on This Device
                </button>
              </form>
            )}

            {activeTab === "owner" && (
              <form onSubmit={handleOwnerSubmit} className="space-y-4">
                {needsOwnerSetup ? (
                  <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 leading-relaxed">
                    First-time owner setup: create your private password now. Only the owner should know this password — it lets you generate and revoke 1-device buyer links.
                  </div>
                ) : (
                  <div className="text-xs text-slate-400">
                    Sign in with your private owner password to use NEXA and manage buyer access links.
                  </div>
                )}

                <div>
                  <label
                    htmlFor="nexa-owner-passcode"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    {needsOwnerSetup ? "Create Owner Password (min. 6 characters)" : "Owner Password"}
                  </label>
                  <div className="relative">
                    <KeyRound
                      size={16}
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500"
                    />
                    <input
                      id="nexa-owner-passcode"
                      type={showPasscode ? "text" : "password"}
                      value={passcode}
                      onChange={(e) => setPasscode(e.target.value)}
                      autoComplete={needsOwnerSetup ? "new-password" : "current-password"}
                      placeholder="Enter owner password"
                      className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-[#080C16] border border-slate-700 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPasscode((prev) => !prev)}
                      aria-label={showPasscode ? "Hide password" : "Show password"}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                    >
                      {showPasscode ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                {needsOwnerSetup && (
                  <div>
                    <label
                      htmlFor="nexa-owner-passcode-confirm"
                      className="block text-xs font-medium text-slate-300 mb-1.5"
                    >
                      Confirm Owner Password
                    </label>
                    <input
                      id="nexa-owner-passcode-confirm"
                      type={showPasscode ? "text" : "password"}
                      value={confirmPasscode}
                      onChange={(e) => setConfirmPasscode(e.target.value)}
                      autoComplete="new-password"
                      placeholder="Re-enter owner password"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#080C16] border border-slate-700 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                    />
                  </div>
                )}

                {formError && (
                  <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200">
                    {formError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-semibold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  {isSubmitting ? <Loader2 size={16} className="animate-spin" /> : <Lock size={16} />}
                  {needsOwnerSetup ? "Save Owner Password & Unlock" : "Unlock Owner Workspace"}
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
