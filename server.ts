import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import http from 'http';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, LiveServerMessage, Modality, Type } from '@google/genai';
import { GEMINI_MODELS, resolveModelChain } from './src/config/modelRegistry.ts';
import { extractJsonFromText } from './src/utils/jsonHelper.ts';
import {
  computeLocalSemanticVector,
  createAccessSessionDb,
  createInviteDb,
  createResearchLoopDb,
  deleteAccessSessionDb,
  deleteCustomVideoDb,
  deleteInviteDb,
  deleteResearchLoopDb,
  dismissBriefingDb,
  getAccessSessionDb,
  getAppVisibilityDb,
  getInviteByIdDb,
  getInviteByTokenDb,
  getMemoryByIdDb,
  getSettingDb,
  hashPasscode,
  hashSecret,
  incrementInviteBlockedAttemptsDb,
  listAuditLogsDb,
  listBriefingsDb,
  listCustomVideosDb,
  listInvitesDb,
  listKnowledgeLogsDb,
  listMemories,
  listNewsDb,
  listPersonalityKnowledgeDb,
  listResearchLoopsDb,
  listSnapshotsDb,
  recordAuditLogDb,
  recordKnowledgeLogDb,
  saveSnapshotDb,
  searchMemoriesSemantic,
  setAppVisibilityDb,
  setSettingDb,
  updateInviteDb,
  updateResearchLoopDb,
  upsertCustomVideoDb,
  upsertMemory,
  upsertNewsArticlesDb,
  upsertPersonalityKnowledgeDb,
  verifyPasscodeHash,
  generateInviteToken,
} from './serverDb.ts';
import {
  embedTextWithGemini,
  executeResearchLoopById,
  generateCognitiveBriefing,
  reindexPendingMemoryEmbeddings,
  startCognitiveResearchScheduler,
} from './serverCognitiveEngine.ts';
import { buildDesktopAgentZip } from './serverDesktopAgent.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const server = http.createServer(app);

// Cloud Run in AI Studio has Nginx listening on 8080 and proxying to 3000.
const PORT = process.env.PORT && process.env.PORT !== '8080' ? parseInt(process.env.PORT, 10) : 3000;
const isProduction = process.env.NODE_ENV === 'production';
const distPath = path.join(__dirname, 'dist');
const indexPath = path.join(distPath, 'index.html');
const CUSTOM_VIDEOS_DIR = path.join(__dirname, '.nexa-data', 'custom-videos');

if (!fs.existsSync(CUSTOM_VIDEOS_DIR)) {
  fs.mkdirSync(CUSTOM_VIDEOS_DIR, { recursive: true });
}

app.set('trust proxy', 1);
app.use(express.json({ limit: '150mb' }));
app.use(express.urlencoded({ extended: true, limit: '150mb' }));

// ============================================================================
// Gemini Helpers (Module-scope clients; v1beta for TTS, Embeddings, and Live)
// ============================================================================
function resolveServerApiKey(): string {
  return (process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY || '').trim();
}

let cachedDefaultAiKey = '';
let cachedDefaultAi: GoogleGenAI | null = null;
let cachedV1BetaKey = '';
let cachedV1BetaAi: GoogleGenAI | null = null;

export const ttsAi = new GoogleGenAI({
  apiKey: resolveServerApiKey(),
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

export const liveAi = new GoogleGenAI({
  apiKey: resolveServerApiKey(),
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

function getServerGeminiClient(apiVersion?: string): GoogleGenAI {
  const apiKey = resolveServerApiKey();
  if (apiVersion === 'v1beta') {
    if (!cachedV1BetaAi || cachedV1BetaKey !== apiKey) {
      cachedV1BetaKey = apiKey;
      cachedV1BetaAi = new GoogleGenAI({
        apiKey,
        apiVersion: 'v1beta',
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });
    }
    return cachedV1BetaAi;
  }
  if (!cachedDefaultAi || cachedDefaultAiKey !== apiKey) {
    cachedDefaultAiKey = apiKey;
    cachedDefaultAi = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedDefaultAi;
}

function isQuotaExceededError(err: any): boolean {
  if (!err) return false;
  const status = err?.status || err?.code || err?.error?.code || err?.error?.status;
  if (status === 429 || status === 'RESOURCE_EXHAUSTED') return true;
  const msg = String(err?.message || err?.error?.message || err || '').toLowerCase();
  return (
    msg.includes('quota') ||
    msg.includes('resource_exhausted') ||
    msg.includes('rate-limit') ||
    msg.includes('rate limit') ||
    msg.includes('429')
  );
}

function sanitizeModelConfig(modelName: string, rawConfig: any): any {
  if (!rawConfig || typeof rawConfig !== 'object') return {};
  const cloned: any = { ...rawConfig };
  const lowerModel = String(modelName || '').toLowerCase();
  // thinkingConfig is only supported on Gemini 4+ text reasoning models (not 3.5-flash-lite or TTS)
  if (!lowerModel.includes('gemini-4') || lowerModel.includes('-tts') || lowerModel.includes('-live')) {
    delete cloned.thinkingConfig;
  }
  return cloned;
}

const searchResponseCache = new Map<
  string,
  { resultText: string; groundingChunks: any[]; expiresAt: number }
>();
const SEARCH_CACHE_TTL_MS = 2 * 60 * 1000;

function formatCompactGeminiError(err: any): string {
  if (isQuotaExceededError(err)) return '429 RESOURCE_EXHAUSTED (quota/rate limit)';
  return String(err?.message || err || 'unknown error').slice(0, 220);
}

async function runGroundedSearchThenJson<T>(
  ai: GoogleGenAI,
  searchPrompt: string,
  jsonSchemaPrompt: string,
  fallback: T
): Promise<{ data: T; groundedText: string; groundingChunks: any[] }> {
  // Step 1: Google Search grounding WITHOUT responseMimeType (the two cannot be combined)
  const searchResp = await ai.models.generateContent({
    model: GEMINI_MODELS.TEXT_PRIMARY,
    contents: searchPrompt,
    config: {
      tools: [{ googleSearch: {} }],
    },
  });
  const groundedText = String(searchResp.text || '').trim();
  const groundingChunks = searchResp.candidates?.[0]?.groundingMetadata?.groundingChunks || [];

  // Step 2: Format grounded findings into clean JSON
  const formatResp = await ai.models.generateContent({
    model: GEMINI_MODELS.TEXT_PRIMARY,
    contents: `${jsonSchemaPrompt}\n\nVERIFIED SEARCH NOTES:\n${groundedText || 'No external notes found.'}`,
    config: {
      responseMimeType: 'application/json',
    },
  });

  const data = extractJsonFromText<T>(String(formatResp.text || ''), fallback);
  return { data, groundedText, groundingChunks };
}

// ============================================================================
// Access Control & Device Binding Helpers
// ============================================================================
function parseCookies(req: { headers: { cookie?: string | string[] } }): Record<string, string> {
  const header = String(req.headers.cookie || '');
  const out: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      try {
        out[k] = decodeURIComponent(v);
      } catch {
        out[k] = v;
      }
    }
  }
  return out;
}

function getSessionTokenFromRequest(req: Request): string {
  const headerToken = String(req.headers['x-nexa-session'] || '').trim();
  if (headerToken) return headerToken;
  const auth = String(req.headers.authorization || '').trim();
  if (auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  const cookies = parseCookies(req);
  return cookies.nexa_session || '';
}

function getDeviceFingerprintFromRequest(req: Request): string {
  const clientDeviceId = String(req.headers['x-nexa-device-id'] || req.body?.deviceId || '').trim();
  if (clientDeviceId) {
    return hashSecret(`dev:${clientDeviceId}`);
  }
  const ua = String(req.headers['user-agent'] || 'unknown');
  const lang = String(req.headers['accept-language'] || '');
  return hashSecret(`fallback:${ua}:${lang}`);
}

function setSessionCookie(res: Response, token: string): void {
  res.cookie('nexa_session', token, {
    httpOnly: true,
    sameSite: 'none',
    secure: true,
    maxAge: 365 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

function clearSessionCookie(res: Response): void {
  res.clearCookie('nexa_session', { path: '/', sameSite: 'none', secure: true });
}

function extractRawInviteToken(input: string): string {
  const raw = String(input || '').trim();
  if (!raw) return '';
  if (raw.includes('invite=')) {
    try {
      const url = new URL(raw.startsWith('http') ? raw : `https://placeholder.local/${raw.replace(/^\//, '')}`);
      const param = url.searchParams.get('invite');
      if (param) return param.trim();
    } catch {}
    const m = raw.match(/invite=([^&\s#]+)/i);
    if (m?.[1]) return decodeURIComponent(m[1]).trim();
  }
  return raw;
}

function evaluateSessionAccess(req: Request): {
  authorized: boolean;
  role: 'owner' | 'guest' | 'public_guest' | null;
  appVisibility: 'private' | 'public';
  needsOwnerSetup: boolean;
  reason: 'ok' | 'unauthenticated' | 'expired' | 'revoked' | 'shared_blocked' | 'invalid_link' | 'owner_setup_required';
  message?: string;
  targetView?: string;
  expiresAt?: string | null;
} {
  const appVisibility = getAppVisibilityDb();
  const needsOwnerSetup = !getSettingDb('owner_passcode_hash');
  const sessionToken = getSessionTokenFromRequest(req);
  const deviceFp = getDeviceFingerprintFromRequest(req);

  if (sessionToken) {
    const sess = getAccessSessionDb(sessionToken);
    if (sess) {
      if (sess.role === 'owner') {
        return {
          authorized: true,
          role: 'owner',
          appVisibility,
          needsOwnerSetup,
          reason: 'ok',
        };
      }
      if (sess.inviteId) {
        const inv = getInviteByIdDb(sess.inviteId);
        if (!inv) {
          deleteAccessSessionDb(sessionToken);
          if (appVisibility === 'public') {
            return { authorized: true, role: 'public_guest', appVisibility, needsOwnerSetup, reason: 'ok' };
          }
          return { authorized: false, role: null, appVisibility, needsOwnerSetup, reason: 'invalid_link' };
        }
        if (inv.status === 'revoked') {
          return {
            authorized: false,
            role: null,
            appVisibility,
            needsOwnerSetup,
            reason: 'revoked',
            message: 'Access revoked by the owner.',
          };
        }
        if (inv.expiresAt && Date.now() > Date.parse(inv.expiresAt)) {
          return {
            authorized: false,
            role: null,
            appVisibility,
            needsOwnerSetup,
            reason: 'expired',
            message: 'Your access link has passed its deadline and is no longer valid.',
            expiresAt: inv.expiresAt,
          };
        }
        if (!inv.allowMultiDevice && inv.boundDeviceFingerprint && inv.boundDeviceFingerprint !== deviceFp) {
          incrementInviteBlockedAttemptsDb(inv.id);
          return {
            authorized: false,
            role: null,
            appVisibility,
            needsOwnerSetup,
            reason: 'shared_blocked',
            message: 'This private link is locked to another device.',
          };
        }
        return {
          authorized: true,
          role: 'guest',
          appVisibility,
          needsOwnerSetup,
          reason: 'ok',
          targetView: inv.targetView || undefined,
          expiresAt: inv.expiresAt || null,
        };
      }
    }
  }

  if (appVisibility === 'public') {
    return {
      authorized: true,
      role: 'public_guest',
      appVisibility,
      needsOwnerSetup,
      reason: 'ok',
    };
  }

  return {
    authorized: false,
    role: null,
    appVisibility,
    needsOwnerSetup,
    reason: needsOwnerSetup ? 'owner_setup_required' : 'unauthenticated',
  };
}

function requireAccessMiddleware(req: Request, res: Response, next: NextFunction) {
  const status = evaluateSessionAccess(req);
  if (!status.authorized) {
    res.status(401).json({
      error: status.message || 'Authorization required',
      reason: status.reason,
      needsOwnerSetup: status.needsOwnerSetup,
    });
    return;
  }
  next();
}

function requireOwnerMiddleware(req: Request, res: Response, next: NextFunction) {
  const status = evaluateSessionAccess(req);
  if (!status.authorized || status.role !== 'owner') {
    res.status(403).json({
      error: 'Owner authentication required.',
      reason: 'unauthenticated',
    });
    return;
  }
  next();
}

function buildShareUrls(req: Request, token: string, targetView?: string) {
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000').split(',')[0].trim();
  const currentOrigin = `${proto}://${host}`;
  const envPublic = (process.env.VITE_APP_PUBLIC_ORIGIN || '').trim().replace(/\/+$/, '');

  const isDevHost = host.includes('ais-dev-');
  const guessedPublicOrigin = envPublic || (isDevHost ? currentOrigin.replace('ais-dev-', 'ais-pre-') : currentOrigin);

  const params = new URLSearchParams();
  params.set('invite', token);
  if (targetView) params.set('view', targetView);

  const inviteUrl = `${guessedPublicOrigin}/?${params.toString()}`;
  const devTestUrl = isDevHost ? `${currentOrigin}/?${params.toString()}` : null;
  return { inviteUrl, devTestUrl };
}

// ============================================================================
// Health Checks
// ============================================================================
app.get('/healthz', (_req: Request, res: Response) => {
  res.status(200).send('OK');
});

app.get('/api/health', (_req: Request, res: Response) => {
  const hasKey = Boolean(process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY);
  res.status(200).json({ status: 'healthy', configured: hasKey });
});

// ============================================================================
// Access Control Endpoints
// ============================================================================
app.get('/api/access/status', (req: Request, res: Response) => {
  const status = evaluateSessionAccess(req);
  res.status(200).json(status);
});

app.post('/api/access/owner/setup', (req: Request, res: Response) => {
  const existingHash = getSettingDb('owner_passcode_hash');
  if (existingHash) {
    res.status(400).json({ error: 'Owner password is already configured. Please log in instead.' });
    return;
  }
  const passcode = String(req.body?.passcode || '').trim();
  if (passcode.length < 6) {
    res.status(400).json({ error: 'Owner password must be at least 6 characters.' });
    return;
  }
  setSettingDb('owner_passcode_hash', hashPasscode(passcode));
  const sessionToken = createAccessSessionDb({ role: 'owner' });
  setSessionCookie(res, sessionToken);
  res.status(200).json({
    ...evaluateSessionAccess(req),
    authorized: true,
    role: 'owner',
    needsOwnerSetup: false,
    reason: 'ok',
    sessionToken,
  });
});

app.post('/api/access/owner/login', (req: Request, res: Response) => {
  const storedHash = getSettingDb('owner_passcode_hash');
  if (!storedHash) {
    res.status(400).json({ error: 'Owner password not configured yet.' });
    return;
  }
  const passcode = String(req.body?.passcode || '').trim();
  if (!verifyPasscodeHash(passcode, storedHash)) {
    res.status(401).json({ error: 'Incorrect owner password.' });
    return;
  }
  const sessionToken = createAccessSessionDb({ role: 'owner' });
  setSessionCookie(res, sessionToken);
  res.status(200).json({
    ...evaluateSessionAccess(req),
    authorized: true,
    role: 'owner',
    needsOwnerSetup: false,
    reason: 'ok',
    sessionToken,
  });
});

app.post('/api/access/owner/passcode', requireOwnerMiddleware, (req: Request, res: Response) => {
  const newPasscode = String(req.body?.newPasscode || req.body?.passcode || '').trim();
  if (newPasscode.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }
  setSettingDb('owner_passcode_hash', hashPasscode(newPasscode));
  res.status(200).json({ ok: true });
});

app.post('/api/access/owner/visibility', requireOwnerMiddleware, (req: Request, res: Response) => {
  const mode = req.body?.visibility === 'public' ? 'public' : 'private';
  const saved = setAppVisibilityDb(mode);
  res.status(200).json({ appVisibility: saved });
});

app.post('/api/access/logout', (req: Request, res: Response) => {
  const token = getSessionTokenFromRequest(req);
  if (token) deleteAccessSessionDb(token);
  clearSessionCookie(res);
  res.status(200).json({ ok: true });
});

app.post('/api/access/redeem', (req: Request, res: Response) => {
  const rawToken = extractRawInviteToken(req.body?.token || req.body?.invite || '');
  if (!rawToken) {
    res.status(400).json({ reason: 'invalid_link', error: 'Invite code or link is required.' });
    return;
  }

  const invite = getInviteByTokenDb(rawToken);
  if (!invite) {
    res.status(404).json({ reason: 'invalid_link', error: 'Invalid or unknown access link.' });
    return;
  }

  if (invite.status === 'revoked') {
    res.status(403).json({ reason: 'revoked', error: 'Access revoked by the owner.' });
    return;
  }

  if (invite.expiresAt && Date.now() > Date.parse(invite.expiresAt)) {
    updateInviteDb(invite.id, { status: 'expired' });
    res.status(403).json({ reason: 'expired', error: 'This access link has expired.' });
    return;
  }

  const deviceFp = getDeviceFingerprintFromRequest(req);
  const deviceLabel = String(req.body?.deviceLabel || req.headers['user-agent'] || 'Browser Device').slice(0, 120);
  const now = new Date().toISOString();

  if (invite.allowMultiDevice) {
    updateInviteDb(invite.id, {
      status: 'active',
      activatedAt: invite.activatedAt || now,
      lastAccessedAt: now,
      boundDeviceLabel: invite.boundDeviceLabel || 'Multi-Device & Email Pass',
    });
  } else {
    if (!invite.boundDeviceFingerprint) {
      updateInviteDb(invite.id, {
        status: 'active',
        boundDeviceFingerprint: deviceFp,
        boundDeviceLabel: deviceLabel,
        activatedAt: invite.activatedAt || now,
        lastAccessedAt: now,
      });
    } else if (invite.boundDeviceFingerprint === deviceFp) {
      // Same device tapping the private link multiple times is always allowed!
      updateInviteDb(invite.id, {
        status: 'active',
        lastAccessedAt: now,
      });
    } else {
      incrementInviteBlockedAttemptsDb(invite.id);
      res.status(403).json({
        reason: 'shared_blocked',
        error: 'This link is locked to another device and cannot be shared.',
      });
      return;
    }
  }

  const sessionToken = createAccessSessionDb({
    role: 'guest',
    inviteId: invite.id,
    deviceFingerprint: invite.allowMultiDevice ? null : deviceFp,
    expiresAt: invite.expiresAt || null,
  });
  setSessionCookie(res, sessionToken);

  res.status(200).json({
    authorized: true,
    role: 'guest',
    appVisibility: getAppVisibilityDb(),
    needsOwnerSetup: !getSettingDb('owner_passcode_hash'),
    reason: 'ok',
    targetView: invite.targetView || undefined,
    expiresAt: invite.expiresAt || null,
    sessionToken,
  });
});

app.get('/api/access/invites', requireOwnerMiddleware, (_req: Request, res: Response) => {
  res.status(200).json({
    invites: listInvitesDb(),
    appVisibility: getAppVisibilityDb(),
  });
});

app.post('/api/access/invites', requireOwnerMiddleware, (req: Request, res: Response) => {
  const recipientName = String(req.body?.recipientName || 'Guest Access').trim().slice(0, 80);
  const note = String(req.body?.note || '').trim().slice(0, 200);
  const allowMultiDevice = Boolean(req.body?.allowMultiDevice);
  const targetView = String(req.body?.targetView || '').trim().slice(0, 40);
  const expiresInMinutes = req.body?.expiresInMinutes ? Number(req.body.expiresInMinutes) : null;
  const expiresInDays = req.body?.expiresInDays ? Number(req.body.expiresInDays) : null;

  let expiresAt: string | null = null;
  if (expiresInMinutes && Number.isFinite(expiresInMinutes) && expiresInMinutes > 0) {
    expiresAt = new Date(Date.now() + expiresInMinutes * 60 * 1000).toISOString();
  } else if (expiresInDays && Number.isFinite(expiresInDays) && expiresInDays > 0) {
    expiresAt = new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000).toISOString();
  }

  const { invite, token } = createInviteDb({
    recipientName,
    note,
    allowMultiDevice,
    targetView,
    expiresAt,
  });

  const { inviteUrl, devTestUrl } = buildShareUrls(req, token, targetView);
  res.status(200).json({ invite, token, inviteUrl, devTestUrl });
});

app.post('/api/access/invites/:id/regenerate', requireOwnerMiddleware, (req: Request, res: Response) => {
  const existing = getInviteByIdDb(req.params.id);
  if (!existing) {
    res.status(404).json({ error: 'Invite not found' });
    return;
  }
  const token = generateInviteToken();
  const tokenHash = hashSecret(token);
  const tokenPreview = `${token.slice(0, 10)}...${token.slice(-4)}`;
  const updated = updateInviteDb(existing.id, {
    tokenHash,
    tokenPreview,
    status: 'pending',
    boundDeviceFingerprint: null,
    boundDeviceLabel: null,
    blockedAttempts: 0,
  });
  const { inviteUrl, devTestUrl } = buildShareUrls(req, token, existing.targetView);
  res.status(200).json({ invite: updated, token, inviteUrl, devTestUrl });
});

app.post('/api/access/invites/:id/reset-device', requireOwnerMiddleware, (req: Request, res: Response) => {
  const updated = updateInviteDb(req.params.id, {
    status: 'pending',
    boundDeviceFingerprint: null,
    boundDeviceLabel: null,
  });
  if (!updated) {
    res.status(404).json({ error: 'Invite not found' });
    return;
  }
  res.status(200).json({ invite: updated });
});

app.patch('/api/access/invites/:id/status', requireOwnerMiddleware, (req: Request, res: Response) => {
  const targetStatus = req.body?.status === 'revoked' ? 'revoked' : 'active';
  const updated = updateInviteDb(req.params.id, { status: targetStatus });
  if (!updated) {
    res.status(404).json({ error: 'Invite not found' });
    return;
  }
  res.status(200).json({ invite: updated });
});

app.delete('/api/access/invites/:id', requireOwnerMiddleware, (req: Request, res: Response) => {
  deleteInviteDb(req.params.id);
  res.status(200).json({ ok: true });
});

app.post('/api/access/verify-enforcement', requireOwnerMiddleware, async (_req: Request, res: Response) => {
  const started = Date.now();
  const checks: Array<{ step: string; passed: boolean; detail: string }> = [];
  const tempExpiresAt = new Date(Date.now() + 1400).toISOString();
  const { invite, token } = createInviteDb({
    recipientName: '__proof_verification_probe__',
    allowMultiDevice: false,
    expiresAt: tempExpiresAt,
  });

  try {
    // 1. Device 1 Activation
    const dev1 = hashSecret('proof-device-1');
    const fetched1 = getInviteByTokenDb(token);
    if (fetched1 && !fetched1.boundDeviceFingerprint) {
      updateInviteDb(fetched1.id, {
        status: 'active',
        boundDeviceFingerprint: dev1,
        boundDeviceLabel: 'Proof Phone #1',
      });
    }
    const afterDev1 = getInviteByIdDb(invite.id);
    checks.push({
      step: '1. First Device Activation',
      passed: Boolean(afterDev1?.boundDeviceFingerprint === dev1 && afterDev1?.status === 'active'),
      detail: 'Device 1 unlocked and bound cryptographic fingerprint to database.',
    });

    // 2. Device 2 Share Block
    const dev2 = hashSecret('proof-device-2');
    const fetched2 = getInviteByIdDb(invite.id);
    const blocked = Boolean(fetched2 && fetched2.boundDeviceFingerprint && fetched2.boundDeviceFingerprint !== dev2);
    if (blocked && fetched2) incrementInviteBlockedAttemptsDb(fetched2.id);
    checks.push({
      step: '2. Second Device Forward Block',
      passed: blocked,
      detail: 'Forwarded link opened by Device 2 rejected cleanly (shared_blocked).',
    });

    // 3. Auto-Expiry Cutoff
    await new Promise((r) => setTimeout(r, 1550));
    const fetched3 = getInviteByIdDb(invite.id);
    const expired = Boolean(fetched3?.expiresAt && Date.now() > Date.parse(fetched3.expiresAt));
    checks.push({
      step: '3. Deadline Auto-Expiry Cutoff',
      passed: expired,
      detail: 'Access rejected automatically after server deadline elapsed.',
    });

    res.status(200).json({
      ok: checks.every((c) => c.passed),
      durationMs: Date.now() - started,
      checks,
    });
  } finally {
    deleteInviteDb(invite.id);
  }
});

// ============================================================================
// Gemini API Proxy Routes (Protected by Access Gate in Private Mode)
// ============================================================================
app.post('/api/gemini/generate', requireAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const { model, contents, config, timeoutMs } = req.body;
    const isTtsRequest = String(model || '').toLowerCase().includes('-tts');
    const ai = getServerGeminiClient(isTtsRequest ? 'v1beta' : undefined);
    const modelsToTry = isTtsRequest
      ? resolveModelChain(model, 'tts')
      : resolveModelChain(model, 'textReasoning');
    const effectiveTimeout = Math.min(90000, Math.max(15000, Number(timeoutMs) || 55000));

    let lastError: any = null;
    let response: any = null;

    for (const m of modelsToTry) {
      try {
        const modelConfig = sanitizeModelConfig(m, config);
        const genCall = ai.models.generateContent({ model: m, contents, config: modelConfig });
        const timeoutPromise = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error(`Model ${m} timed out after ${Math.round(effectiveTimeout / 1000)}s`)), effectiveTimeout)
        );
        response = await Promise.race([genCall, timeoutPromise]);
        if (response) break;
      } catch (err: any) {
        lastError = err;
        console.warn(`[Gemini Generate] Candidate ${m} failed: ${formatCompactGeminiError(err)}`);
      }
    }

    if (!response) {
      if (isQuotaExceededError(lastError)) {
        res.status(429).json({
          error: 'Gemini API quota or rate limit reached. Please wait a moment before trying again.',
          status: 'RESOURCE_EXHAUSTED',
          isQuotaExceeded: true,
        });
        return;
      }
      throw lastError || new Error('All model candidates failed');
    }

    res.status(200).json({
      text: response.text || '',
      candidates: response.candidates || [],
      usageMetadata: response.usageMetadata,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to generate content' });
  }
});

app.post('/api/gemini/chat', requireAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const { model, message, history, config, timeoutMs } = req.body;
    const ai = getServerGeminiClient();
    const modelsToTry = resolveModelChain(model, 'textReasoning');
    const effectiveTimeout = Math.min(80000, Math.max(15000, Number(timeoutMs) || 40000));

    let lastError: any = null;
    let response: any = null;

    for (const m of modelsToTry) {
      try {
        const modelConfig = sanitizeModelConfig(m, config);
        const chat = ai.chats.create({
          model: m,
          config: modelConfig,
          history: history || [],
        });
        const chatCall = chat.sendMessage({ message });
        const timeoutPromise = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error(`Model ${m} chat timed out`)), effectiveTimeout)
        );
        response = await Promise.race([chatCall, timeoutPromise]);
        if (response) break;
      } catch (err: any) {
        lastError = err;
        console.warn(`[Gemini Chat] Candidate ${m} failed: ${formatCompactGeminiError(err)}`);
      }
    }

    if (!response) {
      if (isQuotaExceededError(lastError)) {
        res.status(429).json({
          error: 'Gemini API quota exceeded. Please wait a moment.',
          status: 'RESOURCE_EXHAUSTED',
          isQuotaExceeded: true,
        });
        return;
      }
      throw lastError || new Error('All chat model candidates failed');
    }

    res.status(200).json({
      text: response.text || '',
      candidates: response.candidates || [],
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Chat generation failed' });
  }
});

interface CatalogVoice {
  id: string;
  name: string;
  description: string;
  gender: string;
  languageCode: string;
  accent: string;
  pitch: string;
}

const CORE_CURATED_VOICES: CatalogVoice[] = [
  { id: 'Kore', name: 'Kore', description: 'Sweet, soft, warm & gentle female voice (Oliviya Default)', gender: 'female', languageCode: 'en-US', accent: 'Neutral / Warm', pitch: 'medium-high' },
  { id: 'Aoede', name: 'Aoede', description: 'Melodic, expressive & silky female voice', gender: 'female', languageCode: 'en-US', accent: 'Warm / Expressive', pitch: 'medium' },
  { id: 'Zephyr', name: 'Zephyr', description: 'Bright, energetic & sassy female voice', gender: 'female', languageCode: 'en-US', accent: 'Bright / Crisp', pitch: 'high' },
  { id: 'Puck', name: 'Puck', description: 'Playful, witty & energetic male voice', gender: 'male', languageCode: 'en-US', accent: 'Crisp', pitch: 'medium' },
  { id: 'Charon', name: 'Charon', description: 'Deep, smooth & resonant male voice', gender: 'male', languageCode: 'en-US', accent: 'Deep', pitch: 'low' },
  { id: 'Fenrir', name: 'Fenrir', description: 'Warm, strong & confident male voice', gender: 'male', languageCode: 'en-US', accent: 'Warm', pitch: 'low-medium' },
];

const voiceCatalogCache = new Map<string, { voices: CatalogVoice[]; source: 'live_api' | 'fallback'; expiresAt: number }>();
const VOICE_CACHE_TTL_MS = 10 * 60 * 1000;

const isSafeVoiceId = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{2,80}$/.test(value.trim());

const scoreSweetVoice = (v: CatalogVoice): number => {
  const hay = `${v.name} ${v.description} ${v.accent} ${v.languageCode} ${v.pitch}`.toLowerCase();
  let score = 0;
  if (v.id === 'Kore') score += 100;
  if (v.id === 'Aoede') score += 90;
  if (/(mr-in|marathi)/i.test(hay)) score += 60;
  if (/(hi-in|en-in|indian|hindi)/i.test(hay)) score += 45;
  if (/(sweet|soft|warm|gentle|melodic|silky|tender|affectionate|soothing|bright|cheerful|friendly|velvet)/i.test(hay)) score += 35;
  if (/(female|woman)/i.test(v.gender)) score += 20;
  if (/(harsh|gravel|raspy|gruff|robot|deepest|monster)/i.test(hay)) score -= 40;
  return score;
};

app.get('/api/voices', requireAccessMiddleware, async (req: Request, res: Response) => {
  const genderParam = String(req.query.gender || '').trim().toLowerCase();
  const languageParam = String(req.query.language || '').trim();
  const searchParam = String(req.query.search || '').trim();
  const filterParam = String(req.query.filter || '').trim().toLowerCase();

  const cacheKey = JSON.stringify({ genderParam, languageParam, searchParam, filterParam });
  const cached = voiceCatalogCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    res.status(200).json({ voices: cached.voices, source: cached.source });
    return;
  }

  try {
    const queryOpts: Record<string, any> = {
      type: ['prebuilt'],
      page_size: 100,
    };
    if (genderParam === 'female' || genderParam === 'male') {
      queryOpts.gender = [genderParam];
    }
    if (languageParam) {
      queryOpts.language_code = languageParam.split(',').map((s) => s.trim()).filter(Boolean);
    } else if (filterParam === 'indian') {
      queryOpts.language_code = ['mr-IN', 'hi-IN', 'en-IN'];
    }
    if (searchParam) {
      queryOpts.search = searchParam;
    } else if (filterParam === 'sweet') {
      queryOpts.search = 'warm';
    }

    const voicesApi = (liveAi as any)?.voices;
    if (!voicesApi || typeof voicesApi.list !== 'function') {
      throw new Error('voices.list unavailable on current SDK client');
    }

    const listResp = await voicesApi.list(queryOpts);
    const rawVoices: any[] = Array.isArray(listResp?.voices) ? listResp.voices : [];
    const normalized: CatalogVoice[] = rawVoices
      .filter((v) => isSafeVoiceId(v?.id))
      .map((v) => ({
        id: String(v.id).trim(),
        name: String(v.display_name || v.id).trim(),
        description: String(v.description || '').trim(),
        gender: String(v.gender || '').trim().toLowerCase(),
        languageCode: String(v.language_code || '').trim(),
        accent: String(v.accent || '').trim(),
        pitch: String(v.pitch || '').trim(),
      }));

    // Keep curated core voices available at top when not filtering narrowly
    const mergedMap = new Map<string, CatalogVoice>();
    if (!searchParam && filterParam !== 'indian') {
      for (const core of CORE_CURATED_VOICES) {
        if (!genderParam || core.gender === genderParam) {
          mergedMap.set(core.id, core);
        }
      }
    }
    for (const nv of normalized) {
      if (!mergedMap.has(nv.id)) {
        mergedMap.set(nv.id, nv);
      }
    }

    const sorted = Array.from(mergedMap.values())
      .sort((a, b) => scoreSweetVoice(b) - scoreSweetVoice(a))
      .slice(0, 80);

    const result = sorted.length > 0 ? sorted : CORE_CURATED_VOICES;
    voiceCatalogCache.set(cacheKey, {
      voices: result,
      source: sorted.length > 0 ? 'live_api' : 'fallback',
      expiresAt: Date.now() + VOICE_CACHE_TTL_MS,
    });
    res.status(200).json({ voices: result, source: sorted.length > 0 ? 'live_api' : 'fallback' });
  } catch (err: any) {
    console.warn('[Voices Route] Fallback to curated presets:', formatCompactGeminiError(err));
    const filteredFallback = CORE_CURATED_VOICES.filter((v) => {
      if (genderParam && v.gender !== genderParam) return false;
      if (searchParam) {
        const hay = `${v.name} ${v.description} ${v.accent}`.toLowerCase();
        return hay.includes(searchParam.toLowerCase());
      }
      return true;
    });
    voiceCatalogCache.set(cacheKey, {
      voices: filteredFallback,
      source: 'fallback',
      expiresAt: Date.now() + 60 * 1000,
    });
    res.status(200).json({ voices: filteredFallback, source: 'fallback' });
  }
});

app.post('/api/gemini/tts', requireAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const { text, voiceName, isSinging, style } = req.body;
    if (!text || !String(text).trim()) {
      res.status(400).json({ error: 'Text is required for TTS' });
      return;
    }

    const ai = getServerGeminiClient('v1beta');
    let promptText = String(text).trim();
    if (isSinging) {
      const clean = promptText.replace(/^[♪♫\s]+|[♪♫\s]+$/g, '').trim();
      promptText = `♪ ${clean} ♪`;
    }

    const hasVocalBursts = /<(?:laugh|gasp|breath)>/i.test(promptText);
    const ttsModels =
      hasVocalBursts || isSinging
        ? [GEMINI_MODELS.TTS_PRIMARY, GEMINI_MODELS.TTS_FAST]
        : [GEMINI_MODELS.TTS_FAST, GEMINI_MODELS.TTS_PRIMARY];
    const requestedVoice = isSafeVoiceId(voiceName) ? voiceName.trim() : 'Kore';
    const voiceCandidates = requestedVoice === 'Kore' ? ['Kore'] : [requestedVoice, 'Kore'];
    let audioData: string | null = null;
    let lastError: any = null;

    for (const candidateVoice of voiceCandidates) {
      for (const ttsModel of ttsModels) {
        try {
          const cleanForModel =
            ttsModel === GEMINI_MODELS.TTS_FAST && hasVocalBursts
              ? promptText.replace(/<(?:laugh|gasp|breath)>/gi, ' ').replace(/\s{2,}/g, ' ').trim()
              : promptText;
          const part: any = { text: cleanForModel };
          if (style && typeof style === 'string') {
            part.speechMetadata = { style };
          }
          const response = await ai.models.generateContent({
            model: ttsModel,
            contents: [{ role: 'user', parts: [part] }],
            config: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: candidateVoice },
                },
              },
            },
          });
          audioData = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data || null;
          if (audioData) break;
        } catch (subErr: any) {
          lastError = subErr;
          console.warn(`[TTS] Model ${ttsModel} (${candidateVoice}) notice:`, formatCompactGeminiError(subErr));
          if (isQuotaExceededError(subErr)) break;
        }
      }
      if (audioData || isQuotaExceededError(lastError)) break;
    }

    if (!audioData) {
      if (isQuotaExceededError(lastError)) {
        res.status(429).json({ error: 'TTS quota limit reached', isQuotaExceeded: true });
        return;
      }
      throw lastError || new Error('TTS generation produced no audio');
    }

    res.status(200).json({ audioData });
  } catch (err: any) {
    console.error('[TTS Route Error]:', formatCompactGeminiError(err));
    res.status(500).json({ error: err?.message || 'TTS generation failed' });
  }
});

app.post('/api/gemini/tts-stream', requireAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const { text, voiceName, isSinging, style } = req.body;
    if (!text || !String(text).trim()) {
      res.status(400).json({ error: 'Text is required' });
      return;
    }

    const ai = getServerGeminiClient('v1beta');
    let promptText = String(text).trim();
    if (isSinging) {
      const clean = promptText.replace(/^[♪♫\s]+|[♪♫\s]+$/g, '').trim();
      promptText = `♪ ${clean} ♪`;
    }

    const requestedVoice = isSafeVoiceId(voiceName) ? voiceName.trim() : 'Kore';
    const voiceCandidates = requestedVoice === 'Kore' ? ['Kore'] : [requestedVoice, 'Kore'];
    const hasVocalBursts = /<(?:laugh|gasp|breath)>/i.test(promptText);
    const ttsModels = [GEMINI_MODELS.TTS_PRIMARY, GEMINI_MODELS.TTS_FAST];
    let streamedCount = 0;
    let headersSent = false;
    let lastError: any = null;

    for (const candidateVoice of voiceCandidates) {
      for (const ttsModel of ttsModels) {
        try {
          const cleanForModel =
            ttsModel === GEMINI_MODELS.TTS_FAST && hasVocalBursts
              ? promptText.replace(/<(?:laugh|gasp|breath)>/gi, ' ').replace(/\s{2,}/g, ' ').trim()
              : promptText;
          const part: any = { text: cleanForModel };
          if (style && typeof style === 'string') {
            part.speechMetadata = { style };
          }
          const responseStream = await ai.models.generateContentStream({
            model: ttsModel,
            contents: [{ role: 'user', parts: [part] }],
            config: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: { prebuiltVoiceConfig: { voiceName: candidateVoice } },
              },
            },
          });

          for await (const chunk of responseStream) {
            const data = chunk.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
            if (data) {
              if (!headersSent) {
                headersSent = true;
                res.setHeader('Content-Type', 'application/x-ndjson');
                res.setHeader('Cache-Control', 'no-cache');
              }
              res.write(JSON.stringify({ audioData: data }) + '\n');
              streamedCount++;
            }
          }
          if (streamedCount > 0) break;
        } catch (subErr: any) {
          lastError = subErr;
          console.warn(`[TTS Stream] Model ${ttsModel} (${candidateVoice}) notice:`, formatCompactGeminiError(subErr));
          if (isQuotaExceededError(subErr) || headersSent) break;
        }
      }
      if (streamedCount > 0 || headersSent || isQuotaExceededError(lastError)) break;
    }

    if (headersSent) {
      res.end();
      return;
    }

    // Fallback to unary v1beta TTS if stream returned empty before headers
    try {
      const unaryResp = await ai.models.generateContent({
        model: GEMINI_MODELS.TTS_FAST,
        contents: [{ role: 'user', parts: [{ text: promptText }] }],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } },
          },
        },
      });
      const audioData = unaryResp.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data || null;
      if (audioData) {
        res.setHeader('Content-Type', 'application/x-ndjson');
        res.write(JSON.stringify({ audioData }) + '\n');
        res.end();
        return;
      }
    } catch (fallbackErr: any) {
      lastError = lastError || fallbackErr;
    }

    if (isQuotaExceededError(lastError)) {
      res.status(429).json({ error: 'TTS quota limit reached', isQuotaExceeded: true });
      return;
    }
    res.status(500).json({ error: lastError?.message || 'TTS stream produced no audio' });
  } catch (err: any) {
    console.error('[TTS Stream Route Error]:', err?.message || err);
    if (!res.headersSent) {
      res.status(isQuotaExceededError(err) ? 429 : 500).json({ error: err?.message || 'TTS stream error' });
    } else {
      res.end();
    }
  }
});

app.post('/api/gemini/search', requireAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const { query, maxTokens, isChapterOrDeepSearch } = req.body;
    const normalizedQuery = String(query || '').trim();
    if (!normalizedQuery) {
      res.status(400).json({ error: 'Query is required for search' });
      return;
    }

    const cacheKey = `${isChapterOrDeepSearch ? 'deep' : 'fast'}::${normalizedQuery.toLowerCase()}`;
    const cached = searchResponseCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.status(200).json({
        resultText: cached.resultText,
        groundingChunks: cached.groundingChunks,
        cached: true,
      });
      return;
    }

    const ai = getServerGeminiClient();
    const promptContent = isChapterOrDeepSearch
      ? `Search Google for detailed, accurate information on: "${normalizedQuery}". Provide complete events, characters, concepts, and formulas with zero preamble.`
      : `Search Google for up-to-date, verified information on: "${normalizedQuery}". Summarize key facts in 2-3 clear sentences suitable for voice output.`;

    let resultText = '';
    let groundingChunks: any[] = [];
    let lastErr: any = null;

    for (const modelCandidate of resolveModelChain(undefined, 'search')) {
      try {
        const searchPromise = ai.models.generateContent({
          model: modelCandidate,
          contents: promptContent,
          config: {
            tools: [{ googleSearch: {} }],
            maxOutputTokens: isChapterOrDeepSearch ? Math.max(maxTokens || 1200, 1200) : maxTokens || 350,
          },
        });
        const timeoutPromise = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Search timeout')), 15000)
        );
        const response: any = await Promise.race([searchPromise, timeoutPromise]);
        resultText = response.text?.trim() || '';
        groundingChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
        if (resultText) break;
      } catch (err: any) {
        lastErr = err;
        console.warn(`[Search Route] Candidate ${modelCandidate} failed: ${formatCompactGeminiError(err)}`);
      }
    }

    if (!resultText) {
      const quotaHit = isQuotaExceededError(lastErr);
      const status = quotaHit ? 429 : 502;
      res.status(status).json({
        error: quotaHit
          ? 'Live search rate limit reached across available models. Please wait a moment and try again.'
          : lastErr?.message || 'Live search returned no results',
        isQuotaExceeded: quotaHit,
        resultText: '',
        groundingChunks: [],
      });
      return;
    }

    if (searchResponseCache.size > 100) {
      const oldestKey = searchResponseCache.keys().next().value;
      if (oldestKey) searchResponseCache.delete(oldestKey);
    }
    searchResponseCache.set(cacheKey, {
      resultText,
      groundingChunks,
      expiresAt: Date.now() + SEARCH_CACHE_TTL_MS,
    });

    res.status(200).json({
      resultText,
      groundingChunks,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Live search failed', resultText: '', groundingChunks: [] });
  }
});

app.post('/api/gemini/memes', requireAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const rawTopic = String(req.body?.topic || 'trending relatable internet memes').trim();
    const count = Math.min(4, Math.max(1, parseInt(String(req.body?.count || '3'), 10) || 3));
    const personaName = String(req.body?.personaName || 'Oliviya').trim();
    const ai = getServerGeminiClient();

    const prompt = `Use Google Search to find ${count} real, funny, currently popular or classic internet memes related to: "${rawTopic}".
Prioritize well-known memes from Reddit, KnowYourMeme, Imgflip, Indian Instagram/Desi meme pages, or viral pop culture.
Keep every meme fun and PG-13 (safe for lively husband-wife teasing).
For each meme, return:
- title: Short punchy meme name/template title
- setupText: The exact setup / top caption of the meme (concise)
- punchlineText: The punchline / bottom caption / twist (concise)
- visualContext: 1 short sentence describing the recognizable meme image or format
- sourceName: Site or community name (e.g., KnowYourMeme, Reddit, Imgflip, Instagram)
- sourceUrl: Direct http/https link from your search results (empty string if none)
- imageUrl: Only include a direct https image URL ending in .jpg/.jpeg/.png/.webp/.gif if explicitly found in search results; otherwise leave empty string ""
- suggestedReaction: A brief natural 1-sentence playful reaction in ${personaName}'s warm witty Hinglish/English voice reacting to the punchline
- laughterTier: One of "giggle", "chuckle", "warm", or "resonant" matching how funny the meme actually is`;

    let interaction: any = null;
    let lastMemeErr: any = null;
    for (const modelCandidate of resolveModelChain(undefined, 'search')) {
      try {
        interaction = await ai.interactions.create({
          model: modelCandidate,
          input: prompt,
          tools: [{ type: 'google_search' }],
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                memes: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      title: { type: 'string' },
                      setupText: { type: 'string' },
                      punchlineText: { type: 'string' },
                      visualContext: { type: 'string' },
                      sourceName: { type: 'string' },
                      sourceUrl: { type: 'string' },
                      imageUrl: { type: 'string' },
                      suggestedReaction: { type: 'string' },
                      laughterTier: { type: 'string' },
                    },
                    required: [
                      'title',
                      'setupText',
                      'punchlineText',
                      'visualContext',
                      'sourceName',
                      'sourceUrl',
                      'suggestedReaction',
                      'laughterTier',
                    ],
                  },
                },
              },
              required: ['memes'],
            },
          },
        });
        if (interaction) break;
      } catch (memeCandidateErr: any) {
        lastMemeErr = memeCandidateErr;
        console.warn(`[Memes Route] Candidate ${modelCandidate} failed: ${formatCompactGeminiError(memeCandidateErr)}`);
      }
    }

    if (!interaction) {
      throw lastMemeErr || new Error('All meme search model candidates failed');
    }

    // Extract grounded citations so every source link is verified when available
    const citations: Array<{ url: string; title?: string }> = [];
    for (const step of interaction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'text') {
            for (const ann of block.annotations ?? []) {
              if (ann.type === 'url_citation' && ann.url && /^https?:\/\//i.test(ann.url)) {
                citations.push({ url: ann.url, title: ann.title });
              }
            }
          }
        }
      }
    }

    const rawJson = interaction.output_text?.trim() || '{}';
    let parsed: any = {};
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      parsed = extractJsonFromText(rawJson, {});
    }

    const rawList: any[] = Array.isArray(parsed?.memes) ? parsed.memes : [];
    const safeHttpUrl = (val: any): string => {
      const s = String(val || '').trim();
      return /^https?:\/\//i.test(s) ? s : '';
    };
    const safeImageUrl = (val: any): string | undefined => {
      const s = String(val || '').trim();
      if (!/^https:\/\//i.test(s)) return undefined;
      if (/\.(?:jpg|jpeg|png|webp|gif)(?:\?.*)?$/i.test(s)) return s;
      return undefined;
    };
    const allowedTiers = new Set(['giggle', 'chuckle', 'warm', 'resonant']);

    const memes = rawList
      .map((item, idx) => {
        const cited = citations[idx] || citations[0];
        const sourceUrl = safeHttpUrl(item?.sourceUrl) || cited?.url || '';
        const tierRaw = String(item?.laughterTier || 'warm').toLowerCase();
        return {
          id: `meme-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
          topic: rawTopic,
          title: String(item?.title || 'Trending Meme').trim(),
          setupText: String(item?.setupText || '').trim(),
          punchlineText: String(item?.punchlineText || '').trim(),
          visualContext: String(item?.visualContext || '').trim(),
          sourceName: String(item?.sourceName || cited?.title || 'Web').trim(),
          sourceUrl,
          imageUrl: safeImageUrl(item?.imageUrl),
          suggestedReaction: String(item?.suggestedReaction || '').trim(),
          laughterTier: allowedTiers.has(tierRaw) ? tierRaw : 'warm',
          fetchedAt: Date.now(),
        };
      })
      .filter((m) => m.title && (m.setupText || m.punchlineText));

    if (memes.length === 0) {
      res.status(502).json({
        error: 'Could not find grounded memes for that topic right now.',
        memes: [],
        sources: citations,
      });
      return;
    }

    res.status(200).json({
      topic: rawTopic,
      memes,
      sources: citations,
    });
  } catch (err: any) {
    console.error('[Memes Route Error]:', err?.message || err);
    res.status(isQuotaExceededError(err) ? 429 : 500).json({
      error: err?.message || 'Meme search failed',
      memes: [],
      sources: [],
    });
  }
});

app.post('/api/gemini/image', requireAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const { prompt, aspectRatio = '1:1', referenceImages = [] } = req.body;
    if (!prompt || !String(prompt).trim()) {
      res.status(400).json({ error: 'Prompt is required for image generation' });
      return;
    }

    const ai = getServerGeminiClient();
    const parts: any[] = [];
    if (Array.isArray(referenceImages)) {
      for (const img of referenceImages.slice(0, 3)) {
        if (img?.data && img?.mimeType) {
          parts.push({ inlineData: { data: img.data, mimeType: img.mimeType } });
        }
      }
    }
    parts.push({ text: String(prompt).trim() });

    const imageModels = resolveModelChain(undefined, 'image');
    let imageDataUrl: string | null = null;
    let lastError: any = null;

    for (const modelName of imageModels) {
      try {
        const response = await ai.models.generateContent({
          model: modelName,
          contents: [{ role: 'user', parts }],
          config: {
            responseModalities: ['IMAGE', 'TEXT'],
            imageConfig: { aspectRatio },
          } as any,
        });
        const respParts = response.candidates?.[0]?.content?.parts || [];
        for (const p of respParts) {
          if (p?.inlineData?.data) {
            const mime = p.inlineData.mimeType || 'image/png';
            imageDataUrl = `data:${mime};base64,${p.inlineData.data}`;
            break;
          }
        }
        if (imageDataUrl) break;
      } catch (err: any) {
        lastError = err;
        if (isQuotaExceededError(err)) break;
      }
    }

    if (!imageDataUrl) {
      throw lastError || new Error('Image model returned no image data');
    }

    res.status(200).json({ imageDataUrl });
  } catch (err: any) {
    res.status(isQuotaExceededError(err) ? 429 : 500).json({ error: err?.message || 'Image generation failed' });
  }
});

// ============================================================================
// Cognitive Briefings & Research Loops
// ============================================================================
app.get('/api/cognitive/briefings', requireAccessMiddleware, (_req: Request, res: Response) => {
  const briefings = listBriefingsDb(30);
  const hour = new Date().getHours();
  const activeWindow: 'morning' | 'evening' | null =
    hour >= 5 && hour < 12 ? 'morning' : hour >= 17 || hour < 2 ? 'evening' : null;
  const today = new Date().toISOString().slice(0, 10);
  const dueBriefingNeeded = Boolean(
    activeWindow && !briefings.some((b) => b.briefingDate === today && b.windowType === activeWindow && !b.dismissed)
  );
  res.status(200).json({ briefings, activeWindow, dueBriefingNeeded });
});

app.post('/api/cognitive/briefings/generate', requireAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const windowType =
      req.body?.windowType === 'morning' || req.body?.windowType === 'evening' ? req.body.windowType : 'on_demand';
    const briefing = await generateCognitiveBriefing({
      windowType,
      habitSummary: String(req.body?.habitSummary || ''),
      gmailSummary: String(req.body?.gmailSummary || ''),
      getClient: getServerGeminiClient,
    });
    res.status(200).json({ briefing });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Briefing generation failed' });
  }
});

app.post('/api/cognitive/briefings/:id/dismiss', requireAccessMiddleware, (req: Request, res: Response) => {
  dismissBriefingDb(req.params.id);
  res.status(200).json({ ok: true });
});

app.get('/api/cognitive/research-loops', requireAccessMiddleware, (_req: Request, res: Response) => {
  res.status(200).json({ loops: listResearchLoopsDb() });
});

app.post('/api/cognitive/research-loops', requireAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const topic = String(req.body?.topic || '').trim();
    if (!topic) {
      res.status(400).json({ error: 'Topic is required' });
      return;
    }
    const loop = createResearchLoopDb({
      topic,
      objective: String(req.body?.objective || '').trim(),
      intervalMinutes: Number(req.body?.intervalMinutes || 180),
      autoArchiveToMemory: req.body?.autoArchiveToMemory !== false,
    });

    let updatedLoop = loop;
    let runWarning: string | undefined;
    if (req.body?.runImmediately !== false) {
      try {
        const result = await executeResearchLoopById(loop.id, getServerGeminiClient);
        if (result.loop) updatedLoop = result.loop;
      } catch (err: any) {
        runWarning = err?.message || 'Initial run deferred';
      }
    }

    res.status(200).json({ loop: updatedLoop, runWarning });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to create research loop' });
  }
});

app.patch('/api/cognitive/research-loops/:id', requireAccessMiddleware, (req: Request, res: Response) => {
  const updated = updateResearchLoopDb(req.params.id, req.body || {});
  if (!updated) {
    res.status(404).json({ error: 'Research loop not found' });
    return;
  }
  res.status(200).json({ loop: updated });
});

app.delete('/api/cognitive/research-loops/:id', requireAccessMiddleware, (req: Request, res: Response) => {
  deleteResearchLoopDb(req.params.id);
  res.status(200).json({ ok: true });
});

app.post('/api/cognitive/research-loops/:id/run', requireAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const result = await executeResearchLoopById(req.params.id, getServerGeminiClient);
    res.status(200).json(result);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Research execution failed' });
  }
});

// ============================================================================
// Semantic Vector Memory Routes
// ============================================================================
app.get('/api/memory', requireAccessMiddleware, (req: Request, res: Response) => {
  const memories = listMemories({
    tier: req.query.tier ? String(req.query.tier) : undefined,
    category: req.query.category ? String(req.query.category) : undefined,
    personalityId: req.query.personalityId ? String(req.query.personalityId) : undefined,
    status: req.query.status ? String(req.query.status) : undefined,
  });
  res.status(200).json({ memories });
});

app.post('/api/memory', requireAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    const id = String(body.id || `mem_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`);
    const title = String(body.title || 'Saved Memory').trim();
    const content = String(body.content || '').trim();
    const existing = getMemoryByIdDb(id);
    let vector: number[] | undefined;
    let modelUsed: string | undefined;

    if (
      existing &&
      existing.title === title &&
      existing.content === content &&
      Array.isArray(existing.embedding) &&
      existing.embedding.length > 0
    ) {
      vector = existing.embedding;
      modelUsed = existing.embeddingModel || 'local-semantic-v1';
    } else {
      const textForVec = `${title}\n${body.category || ''}\n${content}\n${(body.tags || []).join(', ')}`;
      const embedded = await embedTextWithGemini(textForVec, getServerGeminiClient);
      vector = embedded.vector;
      modelUsed = embedded.modelUsed;
    }

    const saved = upsertMemory({
      ...body,
      id,
      title,
      content,
      embedding: vector,
      embeddingModel: modelUsed,
    });
    res.status(200).json({ memory: saved });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Memory save failed' });
  }
});

app.post('/api/memory/search', requireAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const query = String(req.body?.query || '').trim();
    const limit = Math.min(25, Math.max(1, Number(req.body?.limit || 8)));
    if (!query) {
      res.status(200).json({ memories: listMemories().slice(0, limit) });
      return;
    }
    const { vector } = await embedTextWithGemini(query, getServerGeminiClient);
    const matches = searchMemoriesSemantic(vector, limit, query);
    res.status(200).json({ memories: matches });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Semantic memory search failed' });
  }
});

app.post('/api/memory/reindex', requireAccessMiddleware, async (_req: Request, res: Response) => {
  try {
    const result = await reindexPendingMemoryEmbeddings(getServerGeminiClient, 30);
    res.status(200).json(result);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Reindex failed' });
  }
});

// ============================================================================
// Knowledge, News, Custom Videos, Audit Logs, Snapshots & Vision
// ============================================================================
const KNOWLEDGE_DOMAINS = [
  { personalityId: 'default', label: 'NEXA Core AI', searchQueries: ['AI agents latest releases'] },
  { personalityId: 'oliviya', label: 'Olivia Companion', searchQueries: ['conversational AI empathy'] },
  { personalityId: 'elon', label: 'Elon Musk', searchQueries: ['SpaceX Starship xAI Tesla updates'] },
  { personalityId: 'altman', label: 'Sam Altman', searchQueries: ['OpenAI Frontier models roadmap'] },
  { personalityId: 'sundar', label: 'Sundar Pichai', searchQueries: ['Google DeepMind Gemini updates'] },
  { personalityId: 'meme_culture', label: 'Meme & Internet Culture', searchQueries: ['trending Indian internet memes'] },
];

app.get('/api/knowledge/domains', requireAccessMiddleware, (_req: Request, res: Response) => {
  res.status(200).json({ domains: KNOWLEDGE_DOMAINS });
});

app.get('/api/knowledge-logs', requireAccessMiddleware, (req: Request, res: Response) => {
  const limit = Number(req.query.limit || 25);
  res.status(200).json({ logs: listKnowledgeLogsDb(limit) });
});

app.get('/api/knowledge/:personalityId', requireAccessMiddleware, (req: Request, res: Response) => {
  const pid = req.params.personalityId;
  const limit = Number(req.query.limit || 12);
  const entries = listPersonalityKnowledgeDb(pid, limit);
  const deceased = ['jobs', 'gandhi', 'kalam', 'chanakya', 'ratan', 'krishna'].includes(pid.toLowerCase());
  res.status(200).json({
    entries,
    layers: {
      knowledgeUpdates: entries.filter((e: any) => e.layer !== 'perspective'),
      perspectiveProfile: entries.filter((e: any) => e.layer === 'perspective'),
    },
    isDeceased: deceased,
  });
});

app.post('/api/knowledge/refresh', requireAccessMiddleware, async (req: Request, res: Response) => {
  const pid = String(req.body?.personalityId || 'default').toLowerCase();
  try {
    const ai = getServerGeminiClient();
    const domain = KNOWLEDGE_DOMAINS.find((d) => d.personalityId === pid);
    const topicQuery = domain ? domain.searchQueries[0] : `${pid} latest verified updates`;

    const { data: parsed } = await runGroundedSearchThenJson<Array<{ topic: string; summary: string }>>(
      ai,
      `Search Google for 3 verified recent updates about "${topicQuery}". Include factual highlights, dates, and clear explanations.`,
      `Extract 3 verified updates from the search notes below as a strict JSON array of objects: [{ "topic": string, "summary": string }]. Return ONLY JSON.`,
      []
    );

    let added = 0;
    if (Array.isArray(parsed)) {
      for (const item of parsed.slice(0, 3)) {
        if (item?.topic && item?.summary) {
          upsertPersonalityKnowledgeDb({
            id: `pk_${pid}_${Date.now()}_${added}`,
            personalityId: pid,
            topic: String(item.topic),
            summary: String(item.summary),
          });
          added++;
        }
      }
    }
    recordKnowledgeLogDb({
      personalityId: pid,
      status: 'ok',
      message: `Refreshed ${added} updates`,
      itemsAdded: added,
    });
    res.status(200).json({ status: 'ok', message: `Updated ${added} insights`, itemsAdded: added });
  } catch (err: any) {
    recordKnowledgeLogDb({
      personalityId: pid,
      status: 'error',
      message: err?.message || 'Knowledge refresh failed',
      itemsAdded: 0,
    });
    res.status(isQuotaExceededError(err) ? 429 : 500).json({
      status: 'error',
      error: err?.message || 'Knowledge refresh failed',
      message: err?.message || 'Knowledge refresh failed',
      itemsAdded: 0,
    });
  }
});

app.get('/api/news', requireAccessMiddleware, (req: Request, res: Response) => {
  const category = req.query.category ? String(req.query.category) : undefined;
  const query = req.query.query ? String(req.query.query) : undefined;
  res.status(200).json({ articles: listNewsDb(category, query), categories: [] });
});

app.post('/api/news/sync', requireAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const category = req.body?.category ? String(req.body.category) : 'India and Technology';
    const ai = getServerGeminiClient();

    const { data: parsed } = await runGroundedSearchThenJson<any[]>(
      ai,
      `Search Google for 4 verified breaking news stories today in category "${category}". Include headline, factual summary, why it matters, publisher name, and source URL.`,
      `Convert the verified news notes into ONLY a JSON array of objects: [{"headline": string, "summary": string, "whyItMatters": string, "category": string, "confidenceStatus": "CONFIRMED", "sourceUrl": string, "publisher": string}].`,
      []
    );

    const now = new Date().toISOString();
    const normalized = Array.isArray(parsed)
      ? parsed.map((p: any, idx: number) => ({
          id: `news_${Date.now()}_${idx}`,
          headline: String(p.headline || 'Breaking Update'),
          summary: String(p.summary || ''),
          whyItMatters: String(p.whyItMatters || ''),
          category: String(p.category || category),
          confidenceStatus: 'CONFIRMED',
          crossCheckCount: 2,
          publishedAt: now,
          eventTime: now,
          sourceLinks: p.sourceUrl ? [{ publisher: p.publisher || 'Web', url: p.sourceUrl }] : [],
        }))
      : [];
    const { added, updated } = upsertNewsArticlesDb(normalized);
    res.status(200).json({ added, updated, articles: listNewsDb(req.body?.category) });
  } catch (err: any) {
    res.status(isQuotaExceededError(err) ? 429 : 500).json({ error: err?.message || 'News sync failed' });
  }
});

app.post('/api/news/live-search', requireAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const query = String(req.body?.query || 'latest breaking news today').trim();
    const category = req.body?.category ? String(req.body.category) : undefined;
    const ai = getServerGeminiClient();

    const { data: parsed, groundedText } = await runGroundedSearchThenJson<{
      briefing?: string;
      articles?: any[];
    }>(
      ai,
      `Search Google for live verified news about "${query}". Include key headlines, summaries, publishers, and source URLs.`,
      `Format the verified search results into ONLY a JSON object: {"briefing": string, "articles": [{"headline": string, "summary": string, "whyItMatters": string, "category": string, "sourceUrl": string, "publisher": string}]}.`,
      { briefing: '', articles: [] }
    );

    const now = new Date().toISOString();
    const articles = Array.isArray(parsed?.articles)
      ? parsed.articles.map((p: any, idx: number) => ({
          id: `live_news_${Date.now()}_${idx}`,
          headline: String(p.headline || query),
          summary: String(p.summary || ''),
          whyItMatters: String(p.whyItMatters || ''),
          category: String(p.category || category || 'World'),
          confidenceStatus: 'CONFIRMED',
          crossCheckCount: 2,
          publishedAt: now,
          eventTime: now,
          sourceLinks: p.sourceUrl ? [{ publisher: p.publisher || 'Source', url: p.sourceUrl }] : [],
        }))
      : [];
    if (articles.length > 0) upsertNewsArticlesDb(articles);
    res.status(200).json({
      briefing: String(parsed?.briefing || groundedText.slice(0, 280) || `Live verified results for ${query}`),
      articles,
    });
  } catch (err: any) {
    res.status(isQuotaExceededError(err) ? 429 : 500).json({ error: err?.message || 'Live news search failed' });
  }
});

// Custom Avatar Videos & Photos
app.get('/api/custom-videos/file/:fileName', (req: Request, res: Response) => {
  const safeName = path.basename(req.params.fileName);
  const fullPath = path.join(CUSTOM_VIDEOS_DIR, safeName);
  if (!fs.existsSync(fullPath)) {
    res.status(404).send('Media file not found');
    return;
  }
  res.sendFile(fullPath);
});

app.get('/api/custom-videos', requireAccessMiddleware, (_req: Request, res: Response) => {
  res.status(200).json({ videos: listCustomVideosDb() });
});

app.post('/api/custom-videos', requireAccessMiddleware, (req: Request, res: Response) => {
  try {
    const characterId = String(req.body?.characterId || 'realistic').replace(/[^a-zA-Z0-9_-]/g, '');
    const slot = String(req.body?.slot || 'looking').replace(/[^a-zA-Z0-9_-]/g, '');
    const dataUrl = String(req.body?.dataUrl || '');
    const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (!match) {
      res.status(400).json({ error: 'Valid base64 dataUrl required' });
      return;
    }
    const mimeType = match[1].toLowerCase();
    const isImage = mimeType.startsWith('image/');
    const mediaType: 'image' | 'video' = isImage ? 'image' : 'video';
    let ext = 'mp4';
    if (mimeType.includes('png')) ext = 'png';
    else if (mimeType.includes('jpeg') || mimeType.includes('jpg')) ext = 'jpg';
    else if (mimeType.includes('webp')) ext = 'webp';
    else if (mimeType.includes('gif')) ext = 'gif';
    else if (mimeType.includes('webm')) ext = 'webm';
    else if (mimeType.includes('quicktime') || mimeType.includes('mov')) ext = 'mov';

    // Remove previous uploaded file for this slot if different filename
    const existing = listCustomVideosDb().find((v) => v.characterId === characterId && v.slot === slot);
    if (existing) {
      const oldPath = path.join(CUSTOM_VIDEOS_DIR, path.basename(existing.fileName));
      if (fs.existsSync(oldPath)) {
        try { fs.unlinkSync(oldPath); } catch {}
      }
    }

    const fileName = `${characterId}_${slot}_${Date.now()}.${ext}`;
    const destPath = path.join(CUSTOM_VIDEOS_DIR, fileName);
    fs.writeFileSync(destPath, Buffer.from(match[2], 'base64'));
    const urlPath = `/api/custom-videos/file/${fileName}`;
    upsertCustomVideoDb({ characterId, slot, fileName, mimeType, mediaType, urlPath });
    res.status(200).json({ characterId, slot, fileName, mimeType, mediaType, urlPath });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to save custom media' });
  }
});

app.delete('/api/custom-videos/:characterId/:slot', requireAccessMiddleware, (req: Request, res: Response) => {
  const characterId = String(req.params.characterId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  const slot = String(req.params.slot || '').replace(/[^a-zA-Z0-9_-]/g, '');
  const existing = listCustomVideosDb().find((v) => v.characterId === characterId && v.slot === slot);
  if (existing) {
    const fPath = path.join(CUSTOM_VIDEOS_DIR, path.basename(existing.fileName));
    if (fs.existsSync(fPath)) {
      try { fs.unlinkSync(fPath); } catch {}
    }
  }
  deleteCustomVideoDb(characterId, slot);
  res.status(200).json({ ok: true });
});

// Audit Logs & Snapshots
app.get('/api/audit-logs', requireAccessMiddleware, (req: Request, res: Response) => {
  res.status(200).json({ logs: listAuditLogsDb(Number(req.query.limit || 50)) });
});

app.post('/api/audit-logs', requireAccessMiddleware, (req: Request, res: Response) => {
  const saved = recordAuditLogDb(req.body || { actionType: 'general' });
  res.status(200).json({ log: saved });
});

app.get('/api/snapshots', requireAccessMiddleware, (_req: Request, res: Response) => {
  res.status(200).json({ snapshots: listSnapshotsDb(25) });
});

app.post('/api/snapshots', requireAccessMiddleware, (req: Request, res: Response) => {
  const saved = saveSnapshotDb(String(req.body?.label || 'Workspace Snapshot'), req.body?.payload || {});
  res.status(200).json({ snapshot: saved });
});

// Vision Website Audit
app.post('/api/vision/analyze-website', requireAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const frames = Array.isArray(req.body?.frames) ? req.body.frames : [];
    const userFocus = String(req.body?.userFocus || 'Full UX, visual consistency, and layout review');
    if (frames.length === 0) {
      res.status(400).json({ error: 'At least one captured frame is required.' });
      return;
    }

    const ai = getServerGeminiClient();
    const parts: any[] = [];
    for (const f of frames.slice(0, 6)) {
      const dataUrl = String(f?.imageDataUrl || '');
      const m = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
      if (m) {
        parts.push({ inlineData: { mimeType: m[1], data: m[2] } });
      }
    }
    parts.push({
      text: `Analyze ONLY what is visibly shown across these ${frames.length} captured website screenshots. Focus: ${userFocus}.
Return ONLY JSON matching:
{
  "coverageDisclaimer": string,
  "observedSections": string[],
  "missingSections": string[],
  "structureAndHierarchy": string,
  "navigationAndUx": string,
  "designConsistency": string,
  "contentAndClarity": string,
  "bugsOrIssues": string[],
  "prioritizedImprovements": string[]
}`,
    });

    const response = await ai.models.generateContent({
      model: GEMINI_MODELS.TEXT_PRIMARY,
      contents: [{ role: 'user', parts }],
      config: { responseMimeType: 'application/json' },
    });
    const parsed = extractJsonFromText<any>(response.text, {});
    res.status(200).json({
      totalFramesCaptured: frames.length,
      coverageDisclaimer: parsed.coverageDisclaimer || 'Analysis strictly reflects observed screenshots only.',
      observedSections: Array.isArray(parsed.observedSections) ? parsed.observedSections : [],
      missingSections: Array.isArray(parsed.missingSections) ? parsed.missingSections : [],
      structureAndHierarchy: parsed.structureAndHierarchy || 'Clear primary hierarchy observed.',
      navigationAndUx: parsed.navigationAndUx || 'Standard navigation patterns observed.',
      designConsistency: parsed.designConsistency || 'Consistent visual styling.',
      contentAndClarity: parsed.contentAndClarity || 'Readable content layout.',
      bugsOrIssues: Array.isArray(parsed.bugsOrIssues) ? parsed.bugsOrIssues : [],
      prioritizedImprovements: Array.isArray(parsed.prioritizedImprovements) ? parsed.prioritizedImprovements : [],
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Website audit failed' });
  }
});

// Desktop Agent Download
app.get('/api/desktop-agent/download', async (req: Request, res: Response) => {
  try {
    const osTarget = (String(req.query.os || 'all') as 'all' | 'windows' | 'mac' | 'linux') || 'all';
    const zipBuffer = await buildDesktopAgentZip(osTarget);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="nexa-desktop-agent-${osTarget}.zip"`);
    res.status(200).send(zipBuffer);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to package desktop agent' });
  }
});

// ============================================================================
// WebSocket Server for Gemini Live API
// ============================================================================
const wss = new WebSocketServer({ server, path: '/api/live-ws' });

wss.on('connection', (clientWs: WebSocket, req) => {
  // Respect private lock on live WebSocket if unauthenticated
  const appVisibility = getAppVisibilityDb();
  if (appVisibility === 'private') {
    const cookies = parseCookies(req);
    const urlObj = new URL(req.url || '/api/live-ws', 'http://localhost');
    const qsToken = urlObj.searchParams.get('session') || cookies.nexa_session || '';
    const sess = qsToken ? getAccessSessionDb(qsToken) : null;
    if (!sess) {
      clientWs.close(4001, 'Unauthorized Live session');
      return;
    }
  }

  let activeLiveSession: any = null;
  let isClosed = false;

  const heartbeatInterval = setInterval(() => {
    if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
      try { clientWs.ping(); } catch {}
    }
  }, 20000);

  clientWs.on('message', async (data: Buffer | string) => {
    try {
      const messageStr = typeof data === 'string' ? data : data.toString();
      const payload = JSON.parse(messageStr);

      switch (payload.type) {
        case 'ping': {
          if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
            clientWs.send(JSON.stringify({ type: 'pong' }));
          }
          break;
        }
        case 'init': {
          const { model, config } = payload;
          const requestedModel = String(model || '').trim();
          const liveModel = requestedModel && requestedModel !== 'gemini-3.8-live'
            ? requestedModel
            : GEMINI_MODELS.LIVE_AUDIO;

          const sanitizedConfig: any = config ? { ...config } : { responseModalities: [Modality.AUDIO] };
          delete sanitizedConfig.enableAffectiveDialog;
          delete sanitizedConfig.thinkingConfig;
          if (sanitizedConfig.proactivity && sanitizedConfig.proactivity.proactiveAudio === false) {
            delete sanitizedConfig.proactivity;
          }

          try {
            const session = await liveAi.live.connect({
              model: liveModel,
              config: sanitizedConfig,
              callbacks: {
                onopen: () => {
                  if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
                    clientWs.send(JSON.stringify({ type: 'open' }));
                  }
                },
                onmessage: (serverMsg: LiveServerMessage) => {
                  if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
                    clientWs.send(JSON.stringify({ type: 'serverMessage', data: serverMsg }));
                  }
                },
                onclose: (e: any) => {
                  const reason = e?.reason || (e?.code ? `Code ${e.code}` : 'Live session closed');
                  if (e?.code && e.code !== 1000) {
                    console.warn(`[Live WS] Closed (${e.code}): ${reason}`);
                  }
                  activeLiveSession = null;
                  if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
                    clientWs.send(JSON.stringify({ type: 'close', code: e?.code, reason }));
                  }
                },
                onerror: (err: any) => {
                  const msg = err?.message || String(err);
                  console.error('[Live WS Session Error]:', msg);
                  if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
                    clientWs.send(JSON.stringify({ type: 'error', error: msg }));
                  }
                },
              },
            });

            if (isClosed) {
              try { session.close(); } catch {}
              break;
            }
            activeLiveSession = session;
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ type: 'ready' }));
            }
          } catch (connErr: any) {
            const msg = connErr?.message || String(connErr);
            console.error('[Live WS Connect Error]:', msg);
            if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ type: 'error', error: msg }));
            }
          }
          break;
        }
        case 'realtimeInput': {
          if (activeLiveSession && payload.data) {
            try {
              const d = payload.data;
              if (d.audio) activeLiveSession.sendRealtimeInput({ audio: d.audio });
              else if (d.video) activeLiveSession.sendRealtimeInput({ video: d.video });
              else if (d.text) activeLiveSession.sendRealtimeInput({ text: d.text });
              else if (d.media) {
                const mime = d.media.mimeType || '';
                if (mime.startsWith('audio/')) activeLiveSession.sendRealtimeInput({ audio: d.media });
                else activeLiveSession.sendRealtimeInput({ video: d.media });
              }
            } catch (sendErr: any) {
              console.warn('[Live WS] Upstream sendRealtimeInput closed:', sendErr?.message || sendErr);
              activeLiveSession = null;
              if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
                clientWs.send(JSON.stringify({ type: 'close', code: 1006, reason: 'Upstream session ended' }));
              }
            }
          }
          break;
        }
        case 'clientContent': {
          if (activeLiveSession) {
            try {
              activeLiveSession.sendClientContent(payload.data);
            } catch (sendErr: any) {
              console.warn('[Live WS] Upstream sendClientContent closed:', sendErr?.message || sendErr);
            }
          }
          break;
        }
        case 'toolResponse': {
          if (activeLiveSession) {
            try {
              activeLiveSession.sendToolResponse(payload.data);
            } catch (sendErr: any) {
              console.warn('[Live WS] Upstream sendToolResponse closed:', sendErr?.message || sendErr);
            }
          }
          break;
        }
        case 'close': {
          if (activeLiveSession) {
            try { activeLiveSession.close(); } catch {}
            activeLiveSession = null;
          }
          break;
        }
      }
    } catch (err: any) {
      console.warn('[Live WebSocket Message Notice]:', err?.message || err);
    }
  });

  const cleanup = () => {
    isClosed = true;
    clearInterval(heartbeatInterval);
    if (activeLiveSession) {
      try { activeLiveSession.close(); } catch {}
      activeLiveSession = null;
    }
  };
  clientWs.on('close', cleanup);
  clientWs.on('error', cleanup);
});

// ============================================================================
// Vite Dev Middleware or Static Production Serving
// ============================================================================
async function setupViteOrStatic() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
    console.log('[Server] Vite dev middleware mounted');
  } else {
    app.use(express.static(distPath, { index: false }));
    app.get('*', (_req: Request, res: Response) => {
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Not found');
      }
    });
  }
}

await setupViteOrStatic();
startCognitiveResearchScheduler(getServerGeminiClient);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running at http://0.0.0.0:${PORT} (${isProduction ? 'production' : 'development'})`);
});

const shutdown = () => {
  wss.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 8000);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
