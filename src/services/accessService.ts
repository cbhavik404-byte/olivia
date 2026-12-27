export type AccessDenialReason =
  | "ok"
  | "unauthenticated"
  | "expired"
  | "revoked"
  | "shared_blocked"
  | "invalid_link"
  | "owner_setup_required";

export type AppVisibilityMode = "private" | "public";

export interface OwnerContactInfo {
  ownerName: string;
  phone: string;
  email: string;
  instagramHandle: string;
  instagramUrl: string;
}

export const DEFAULT_OWNER_CONTACT: OwnerContactInfo = {
  ownerName: "Bhavik",
  phone: "+91 9372882026",
  email: "cbhavik404@gmail.com",
  instagramHandle: "@bhavik_builds",
  instagramUrl: "https://instagram.com/",
};

export interface AccessStatusResponse {
  authorized: boolean;
  role: "owner" | "guest" | "public_guest" | null;
  appVisibility: AppVisibilityMode;
  needsOwnerSetup: boolean;
  reason: AccessDenialReason;
  message?: string;
  targetView?: string;
  expiresAt?: string | null;
  contact?: OwnerContactInfo;
}

export interface AccessInviteRecord {
  id: string;
  tokenPreview: string | null;
  recipientName: string;
  note: string;
  status: string;
  allowMultiDevice: boolean;
  targetView: string;
  boundDeviceLabel: string | null;
  blockedAttempts: number;
  createdAt: string;
  activatedAt: string | null;
  expiresAt: string | null;
  lastAccessedAt: string | null;
}

export interface AccessEnforcementProofCheck {
  step: string;
  passed: boolean;
  detail: string;
}

const SESSION_TOKEN_KEY = "nexa_access_session_token";
const DEVICE_ID_KEY = "nexa_stable_device_id";
const SAVED_INVITE_KEY = "nexa_saved_invite_token";

export function getOrCreateStableDeviceId(): string {
  if (typeof window === "undefined") return "server-ssr";
  try {
    let existing = localStorage.getItem(DEVICE_ID_KEY);
    if (!existing || existing.length < 8) {
      existing =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `dev_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
      localStorage.setItem(DEVICE_ID_KEY, existing);
    }
    return existing;
  } catch {
    return "browser-device-fallback";
  }
}

export function getStoredSessionToken(): string {
  if (typeof window === "undefined") return "";
  try {
    return localStorage.getItem(SESSION_TOKEN_KEY) || "";
  } catch {
    return "";
  }
}

export function setStoredSessionToken(token: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (token) localStorage.setItem(SESSION_TOKEN_KEY, token);
    else localStorage.removeItem(SESSION_TOKEN_KEY);
  } catch {}
}

export function getStoredInviteToken(): string {
  if (typeof window === "undefined") return "";
  try {
    return localStorage.getItem(SAVED_INVITE_KEY) || "";
  } catch {
    return "";
  }
}

export function setStoredInviteToken(token: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (token) localStorage.setItem(SAVED_INVITE_KEY, token);
    else localStorage.removeItem(SAVED_INVITE_KEY);
  } catch {}
}

export function isDevPreviewOrigin(): boolean {
  if (typeof window === "undefined") return false;
  return window.location.hostname.includes("ais-dev-");
}

export function toPublicAppOrigin(): string {
  if (typeof window === "undefined") return "";
  const envPublic = ((import.meta as any).env?.VITE_APP_PUBLIC_ORIGIN || "").trim().replace(/\/+$/, "");
  if (envPublic) return envPublic;
  const { protocol, host } = window.location;
  if (host.includes("ais-dev-")) {
    return `${protocol}//${host.replace("ais-dev-", "ais-pre-")}`;
  }
  return `${protocol}//${host}`;
}

function buildAuthHeaders(extra?: HeadersInit): Headers {
  const headers = new Headers(extra || {});
  const sess = getStoredSessionToken();
  if (sess && !headers.has("x-nexa-session")) {
    headers.set("x-nexa-session", sess);
  }
  const devId = getOrCreateStableDeviceId();
  if (devId && !headers.has("x-nexa-device-id")) {
    headers.set("x-nexa-device-id", devId);
  }
  return headers;
}

const nativeFetch: typeof fetch | null =
  typeof window !== "undefined" && typeof window.fetch === "function"
    ? window.fetch.bind(window)
    : typeof fetch === "function"
    ? fetch
    : null;

export async function apiFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const fetchImpl = nativeFetch || fetch;
  const headers = buildAuthHeaders(init.headers);
  const res = await fetchImpl(input, {
    ...init,
    headers,
    credentials: "include",
  });

  if (res.status === 401 && typeof window !== "undefined") {
    const clone = res.clone();
    clone
      .json()
      .then((data) => {
        if (data?.reason && data.reason !== "ok") {
          window.dispatchEvent(new CustomEvent("nexa-access-revoked", { detail: data }));
        }
      })
      .catch(() => {});
  }
  return res;
}

let fetchInterceptorInstalled = false;
export function installProtectedFetchInterceptor(): void {
  if (fetchInterceptorInstalled || typeof window === "undefined") return;
  fetchInterceptorInstalled = true;

  const origFetch = nativeFetch || (typeof window.fetch === "function" ? window.fetch.bind(window) : null);
  if (!origFetch) return;

  const wrappedFetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const urlStr = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (urlStr.startsWith("/api/") || urlStr.startsWith(`${window.location.origin}/api/`)) {
      const headers = buildAuthHeaders(init?.headers);
      return origFetch(input, { ...init, headers, credentials: "include" });
    }
    return origFetch(input, init);
  };

  try {
    const ownDesc = Object.getOwnPropertyDescriptor(window, "fetch");
    if (ownDesc && !ownDesc.configurable && !ownDesc.writable && !ownDesc.set) {
      return;
    }
    Object.defineProperty(window, "fetch", {
      value: wrappedFetch,
      configurable: true,
      writable: true,
    });
  } catch {
    // Window.fetch is locked/read-only in this runtime; apiFetch already attaches session/device headers directly.
  }
}

export async function fetchAccessStatus(): Promise<AccessStatusResponse> {
  const res = await apiFetch("/api/access/status");
  if (!res.ok) {
    throw new Error(`Status check failed (${res.status})`);
  }
  return res.json();
}

export async function redeemInviteToken(tokenOrUrl: string): Promise<AccessStatusResponse> {
  const clean = String(tokenOrUrl || "").trim();
  const deviceLabel =
    typeof navigator !== "undefined"
      ? `${navigator.platform || "Device"} · ${navigator.userAgent.slice(0, 60)}`
      : "Browser Device";
  const res = await apiFetch("/api/access/redeem", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      token: clean,
      deviceId: getOrCreateStableDeviceId(),
      deviceLabel,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err: any = new Error(data.error || "Could not activate invite link.");
    err.reason = data.reason || "invalid_link";
    throw err;
  }
  if (data.sessionToken) setStoredSessionToken(data.sessionToken);
  // Extract raw nxl_ token if pasted as URL so device can re-verify cleanly even after reload
  const match = clean.match(/(nxl_[A-Za-z0-9_-]+)/);
  if (match?.[1]) setStoredInviteToken(match[1]);
  return data;
}

export async function setupOwnerPasscode(passcode: string): Promise<AccessStatusResponse> {
  const res = await apiFetch("/api/access/owner/setup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ passcode }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to save owner password.");
  if (data.sessionToken) setStoredSessionToken(data.sessionToken);
  return data;
}

export async function loginAsOwner(passcode: string): Promise<AccessStatusResponse> {
  const res = await apiFetch("/api/access/owner/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ passcode }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Incorrect owner password.");
  if (data.sessionToken) setStoredSessionToken(data.sessionToken);
  return data;
}

export async function updateOwnerPasscode(newPasscode: string): Promise<void> {
  const res = await apiFetch("/api/access/owner/passcode", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ newPasscode }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to update password.");
}

export async function setOwnerAppVisibility(visibility: AppVisibilityMode): Promise<AppVisibilityMode> {
  const res = await apiFetch("/api/access/owner/visibility", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ visibility }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to update app visibility.");
  return data.appVisibility === "public" ? "public" : "private";
}

export async function listOwnerInvitesWithVisibility(): Promise<{
  invites: AccessInviteRecord[];
  appVisibility: AppVisibilityMode;
}> {
  const res = await apiFetch("/api/access/invites");
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to load invite links.");
  return {
    invites: Array.isArray(data.invites) ? data.invites : [],
    appVisibility: data.appVisibility === "public" ? "public" : "private",
  };
}

export async function createOwnerInvite(payload: {
  recipientName: string;
  note?: string;
  allowMultiDevice?: boolean;
  targetView?: string;
  expiresInMinutes?: number | null;
  expiresInDays?: number | null;
}): Promise<{
  invite: AccessInviteRecord;
  token: string;
  inviteUrl: string;
  devTestUrl?: string | null;
}> {
  const res = await apiFetch("/api/access/invites", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to create invite.");
  return data;
}

export async function regenerateOwnerInvite(id: string): Promise<{
  invite: AccessInviteRecord;
  token: string;
  inviteUrl: string;
  devTestUrl?: string | null;
}> {
  const res = await apiFetch(`/api/access/invites/${encodeURIComponent(id)}/regenerate`, {
    method: "POST",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to regenerate invite.");
  return data;
}

export async function resetOwnerInviteDevice(id: string): Promise<AccessInviteRecord> {
  const res = await apiFetch(`/api/access/invites/${encodeURIComponent(id)}/reset-device`, {
    method: "POST",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to reset device lock.");
  return data.invite;
}

export async function setOwnerInviteStatus(id: string, status: "active" | "revoked"): Promise<AccessInviteRecord> {
  const res = await apiFetch(`/api/access/invites/${encodeURIComponent(id)}/status`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to update invite status.");
  return data.invite;
}

export async function deleteOwnerInvite(id: string): Promise<void> {
  const res = await apiFetch(`/api/access/invites/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error("Failed to delete invite.");
}

export async function verifyOwnerAccessEnforcement(): Promise<{
  ok: boolean;
  durationMs: number;
  checks: AccessEnforcementProofCheck[];
}> {
  const res = await apiFetch("/api/access/verify-enforcement", { method: "POST" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Verification probe failed.");
  return data;
}

export async function logoutAccess(): Promise<void> {
  await apiFetch("/api/access/logout", { method: "POST" }).catch(() => {});
  setStoredSessionToken(null);
  setStoredInviteToken(null);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("nexa-access-revoked", { detail: { reason: "unauthenticated" } }));
  }
}
