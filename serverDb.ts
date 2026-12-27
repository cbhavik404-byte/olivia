import Database from 'better-sqlite3';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.join(__dirname, '.nexa-data');
const DB_PATH = path.join(DATA_DIR, 'nexa.db');
const ACCESS_VAULT_PATH = path.join(DATA_DIR, 'access-vault.json');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('synchronous = NORMAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updatedAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS access_invites (
    id TEXT PRIMARY KEY,
    tokenHash TEXT NOT NULL UNIQUE,
    tokenPreview TEXT,
    recipientName TEXT NOT NULL,
    note TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending',
    allowMultiDevice INTEGER NOT NULL DEFAULT 0,
    targetView TEXT DEFAULT '',
    boundDeviceFingerprint TEXT,
    boundDeviceLabel TEXT,
    blockedAttempts INTEGER NOT NULL DEFAULT 0,
    createdAt TEXT NOT NULL,
    activatedAt TEXT,
    expiresAt TEXT,
    lastAccessedAt TEXT
  );

  CREATE TABLE IF NOT EXISTS access_sessions (
    token TEXT PRIMARY KEY,
    role TEXT NOT NULL,
    inviteId TEXT,
    deviceFingerprint TEXT,
    createdAt TEXT NOT NULL,
    expiresAt TEXT
  );

  CREATE TABLE IF NOT EXISTS memories (
    id TEXT PRIMARY KEY,
    userId TEXT NOT NULL DEFAULT 'bhavik-core',
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'Active',
    tags TEXT NOT NULL DEFAULT '[]',
    source TEXT NOT NULL DEFAULT 'Automatic',
    status TEXT NOT NULL DEFAULT 'Active',
    verificationStatus TEXT NOT NULL DEFAULT 'AIExtracted',
    confidence REAL NOT NULL DEFAULT 0.9,
    tier TEXT DEFAULT 'long_term',
    resolutionStatus TEXT DEFAULT 'active',
    projectName TEXT,
    personalityId TEXT DEFAULT 'shared',
    embedding TEXT,
    embeddingModel TEXT,
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL,
    lastRecalledAt TEXT,
    recallCount INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS cognitive_briefings (
    id TEXT PRIMARY KEY,
    windowType TEXT NOT NULL,
    briefingDate TEXT NOT NULL,
    title TEXT NOT NULL,
    executiveSummary TEXT NOT NULL,
    priorities TEXT NOT NULL DEFAULT '[]',
    projectHighlights TEXT NOT NULL DEFAULT '[]',
    researchHighlights TEXT NOT NULL DEFAULT '[]',
    suggestedActions TEXT NOT NULL DEFAULT '[]',
    modelUsed TEXT,
    dismissed INTEGER NOT NULL DEFAULT 0,
    createdAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS research_loops (
    id TEXT PRIMARY KEY,
    topic TEXT NOT NULL,
    objective TEXT DEFAULT '',
    intervalMinutes INTEGER NOT NULL DEFAULT 180,
    autoArchiveToMemory INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'active',
    runCount INTEGER NOT NULL DEFAULT 0,
    lastRunAt TEXT,
    nextRunAt TEXT,
    lastError TEXT,
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS research_findings (
    id TEXT PRIMARY KEY,
    loopId TEXT NOT NULL,
    headline TEXT NOT NULL,
    synthesis TEXT NOT NULL,
    architectureTakeaways TEXT NOT NULL DEFAULT '[]',
    sources TEXT NOT NULL DEFAULT '[]',
    savedMemoryId TEXT,
    createdAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS news_articles (
    id TEXT PRIMARY KEY,
    headline TEXT NOT NULL,
    summary TEXT NOT NULL,
    whyItMatters TEXT DEFAULT '',
    category TEXT NOT NULL,
    confidenceStatus TEXT NOT NULL DEFAULT 'CONFIRMED',
    crossCheckCount INTEGER NOT NULL DEFAULT 1,
    publishedAt TEXT NOT NULL,
    eventTime TEXT,
    sourceLinks TEXT NOT NULL DEFAULT '[]',
    createdAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS personality_knowledge (
    id TEXT PRIMARY KEY,
    personalityId TEXT NOT NULL,
    layer TEXT NOT NULL DEFAULT 'knowledge_update',
    topic TEXT NOT NULL,
    summary TEXT NOT NULL,
    verificationStatus TEXT NOT NULL DEFAULT 'CONFIRMED',
    sourceDate TEXT,
    publishedAt TEXT,
    retrievedAt TEXT NOT NULL,
    sourceUrl TEXT,
    sourceTitle TEXT
  );

  CREATE TABLE IF NOT EXISTS knowledge_logs (
    id TEXT PRIMARY KEY,
    personalityId TEXT NOT NULL,
    status TEXT NOT NULL,
    message TEXT NOT NULL,
    itemsAdded INTEGER NOT NULL DEFAULT 0,
    itemsUpdated INTEGER NOT NULL DEFAULT 0,
    createdAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS custom_videos (
    characterId TEXT NOT NULL,
    slot TEXT NOT NULL,
    fileName TEXT NOT NULL,
    mimeType TEXT NOT NULL,
    mediaType TEXT NOT NULL DEFAULT 'video',
    urlPath TEXT NOT NULL,
    updatedAt TEXT NOT NULL,
    PRIMARY KEY (characterId, slot)
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    actionType TEXT NOT NULL,
    target TEXT,
    description TEXT,
    status TEXT NOT NULL,
    metadata TEXT,
    createdAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS snapshots (
    id TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    payload TEXT NOT NULL,
    createdAt TEXT NOT NULL
  );
`);

try {
  db.exec(`ALTER TABLE custom_videos ADD COLUMN mediaType TEXT NOT NULL DEFAULT 'video'`);
} catch {
  // Column already exists
}

function safeJsonParse<T>(raw: any, fallback: T): T {
  if (raw === null || raw === undefined) return fallback;
  if (typeof raw !== 'string') return raw as T;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

// ============================================================================
// Settings & Access Vault Sync
// ============================================================================
function readAccessVault(): {
  version: number;
  updatedAt: string;
  settings: Array<{ key: string; value: string; updatedAt: string }>;
  invites: any[];
} {
  try {
    if (fs.existsSync(ACCESS_VAULT_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(ACCESS_VAULT_PATH, 'utf8'));
      return {
        version: Number(parsed?.version || 1),
        updatedAt: String(parsed?.updatedAt || new Date().toISOString()),
        settings: Array.isArray(parsed?.settings) ? parsed.settings : [],
        invites: Array.isArray(parsed?.invites) ? parsed.invites : [],
      };
    }
  } catch (err) {
    console.warn('[ServerDb] Could not parse access-vault.json:', err);
  }
  return { version: 1, updatedAt: new Date().toISOString(), settings: [], invites: [] };
}

function writeAccessVault(): void {
  try {
    const settingsRows = db
      .prepare(`SELECT key, value, updatedAt FROM settings WHERE key IN ('invite_signing_secret', 'owner_passcode_hash', 'app_visibility')`)
      .all() as Array<{ key: string; value: string; updatedAt: string }>;
    const inviteRows = db.prepare(`SELECT * FROM access_invites ORDER BY createdAt DESC`).all();
    const payload = {
      version: 1,
      updatedAt: new Date().toISOString(),
      settings: settingsRows,
      invites: inviteRows,
    };
    fs.writeFileSync(ACCESS_VAULT_PATH, JSON.stringify(payload, null, 2), 'utf8');
  } catch (err) {
    console.warn('[ServerDb] Could not sync access-vault.json:', err);
  }
}

export function getSettingDb(key: string): string | null {
  const row = db.prepare(`SELECT value FROM settings WHERE key = ?`).get(key) as { value: string } | undefined;
  return row ? row.value : null;
}

export function setSettingDb(key: string, value: string): void {
  const now = new Date().toISOString();
  db.prepare(`INSERT INTO settings (key, value, updatedAt) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updatedAt = excluded.updatedAt`).run(
    key,
    value,
    now
  );
  if (key === 'invite_signing_secret' || key === 'owner_passcode_hash' || key === 'app_visibility') {
    writeAccessVault();
  }
}

// Hydrate settings & invites from access-vault.json on startup if DB doesn't have them
(function hydrateFromAccessVault() {
  const vault = readAccessVault();
  for (const s of vault.settings) {
    if (s?.key && typeof s.value === 'string' && !getSettingDb(s.key)) {
      db.prepare(`INSERT OR IGNORE INTO settings (key, value, updatedAt) VALUES (?, ?, ?)`).run(
        s.key,
        s.value,
        s.updatedAt || new Date().toISOString()
      );
    }
  }
  if (!getSettingDb('invite_signing_secret')) {
    setSettingDb('invite_signing_secret', crypto.randomBytes(32).toString('hex'));
  }
  if (!getSettingDb('app_visibility')) {
    setSettingDb('app_visibility', 'private');
  }
  for (const inv of vault.invites) {
    if (inv?.id && inv?.tokenHash) {
      db.prepare(
        `INSERT OR IGNORE INTO access_invites (id, tokenHash, tokenPreview, recipientName, note, status, allowMultiDevice, targetView, boundDeviceFingerprint, boundDeviceLabel, blockedAttempts, createdAt, activatedAt, expiresAt, lastAccessedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        inv.id,
        inv.tokenHash,
        inv.tokenPreview || null,
        inv.recipientName || 'Guest Access',
        inv.note || '',
        inv.status || 'pending',
        inv.allowMultiDevice ? 1 : 0,
        inv.targetView || '',
        inv.boundDeviceFingerprint || null,
        inv.boundDeviceLabel || null,
        Number(inv.blockedAttempts || 0),
        inv.createdAt || new Date().toISOString(),
        inv.activatedAt || null,
        inv.expiresAt || null,
        inv.lastAccessedAt || null
      );
    }
  }
})();

// ============================================================================
// Access Control (Owner Auth, 1-Device & Multi-Device Invites, Sessions)
// ============================================================================
export function hashSecret(raw: string): string {
  const secret = getSettingDb('invite_signing_secret') || 'nexa-default-secret';
  return crypto.createHmac('sha256', secret).update(raw).digest('hex');
}

export function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasscodeHash(passcode: string, stored: string): boolean {
  if (!stored || !stored.includes(':')) return false;
  const [salt, expectedHex] = stored.split(':');
  const derivedHex = crypto.scryptSync(passcode, salt, 32).toString('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(derivedHex, 'hex'), Buffer.from(expectedHex, 'hex'));
  } catch {
    return false;
  }
}

export function getAppVisibilityDb(): 'private' | 'public' {
  return getSettingDb('app_visibility') === 'public' ? 'public' : 'private';
}

export function setAppVisibilityDb(mode: 'private' | 'public'): 'private' | 'public' {
  const normalized = mode === 'public' ? 'public' : 'private';
  setSettingDb('app_visibility', normalized);
  return normalized;
}

export interface InviteRecordDb {
  id: string;
  tokenHash: string;
  tokenPreview: string | null;
  recipientName: string;
  note: string;
  status: string;
  allowMultiDevice: boolean;
  targetView: string;
  boundDeviceFingerprint: string | null;
  boundDeviceLabel: string | null;
  blockedAttempts: number;
  createdAt: string;
  activatedAt: string | null;
  expiresAt: string | null;
  lastAccessedAt: string | null;
}

function mapInviteRow(row: any): InviteRecordDb {
  return {
    id: row.id,
    tokenHash: row.tokenHash,
    tokenPreview: row.tokenPreview || null,
    recipientName: row.recipientName,
    note: row.note || '',
    status: row.status,
    allowMultiDevice: Boolean(row.allowMultiDevice),
    targetView: row.targetView || '',
    boundDeviceFingerprint: row.boundDeviceFingerprint || null,
    boundDeviceLabel: row.boundDeviceLabel || null,
    blockedAttempts: Number(row.blockedAttempts || 0),
    createdAt: row.createdAt,
    activatedAt: row.activatedAt || null,
    expiresAt: row.expiresAt || null,
    lastAccessedAt: row.lastAccessedAt || null,
  };
}

export function generateInviteToken(): string {
  return `nxl_${crypto.randomBytes(18).toString('base64url')}`;
}

export function createInviteDb(params: {
  recipientName: string;
  note?: string;
  allowMultiDevice?: boolean;
  targetView?: string;
  expiresAt?: string | null;
}): { invite: InviteRecordDb; token: string } {
  const id = `inv_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const token = generateInviteToken();
  const tokenHash = hashSecret(token);
  const tokenPreview = `${token.slice(0, 10)}...${token.slice(-4)}`;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO access_invites (id, tokenHash, tokenPreview, recipientName, note, status, allowMultiDevice, targetView, blockedAttempts, createdAt, expiresAt)
     VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, 0, ?, ?)`
  ).run(
    id,
    tokenHash,
    tokenPreview,
    params.recipientName || 'Guest Access',
    params.note || '',
    params.allowMultiDevice ? 1 : 0,
    params.targetView || '',
    now,
    params.expiresAt || null
  );
  writeAccessVault();
  const row = db.prepare(`SELECT * FROM access_invites WHERE id = ?`).get(id);
  return { invite: mapInviteRow(row), token };
}

export function listInvitesDb(): InviteRecordDb[] {
  const rows = db.prepare(`SELECT * FROM access_invites ORDER BY createdAt DESC`).all();
  return rows.map(mapInviteRow);
}

export function getInviteByIdDb(id: string): InviteRecordDb | null {
  const row = db.prepare(`SELECT * FROM access_invites WHERE id = ?`).get(id);
  return row ? mapInviteRow(row) : null;
}

export function getInviteByTokenDb(rawToken: string): InviteRecordDb | null {
  const clean = String(rawToken || '').trim();
  if (!clean) return null;
  const tokenHash = hashSecret(clean);
  const row = db.prepare(`SELECT * FROM access_invites WHERE tokenHash = ?`).get(tokenHash);
  return row ? mapInviteRow(row) : null;
}

export function updateInviteDb(
  id: string,
  updates: Partial<{
    tokenHash: string;
    tokenPreview: string;
    status: string;
    boundDeviceFingerprint: string | null;
    boundDeviceLabel: string | null;
    blockedAttempts: number;
    activatedAt: string | null;
    lastAccessedAt: string | null;
    expiresAt: string | null;
  }>
): InviteRecordDb | null {
  const existing = getInviteByIdDb(id);
  if (!existing) return null;
  const fields: string[] = [];
  const values: any[] = [];

  if (updates.tokenHash !== undefined) {
    fields.push('tokenHash = ?');
    values.push(updates.tokenHash);
  }
  if (updates.tokenPreview !== undefined) {
    fields.push('tokenPreview = ?');
    values.push(updates.tokenPreview);
  }
  if (updates.status !== undefined) {
    fields.push('status = ?');
    values.push(updates.status);
  }
  if (updates.boundDeviceFingerprint !== undefined) {
    fields.push('boundDeviceFingerprint = ?');
    values.push(updates.boundDeviceFingerprint);
  }
  if (updates.boundDeviceLabel !== undefined) {
    fields.push('boundDeviceLabel = ?');
    values.push(updates.boundDeviceLabel);
  }
  if (updates.blockedAttempts !== undefined) {
    fields.push('blockedAttempts = ?');
    values.push(updates.blockedAttempts);
  }
  if (updates.activatedAt !== undefined) {
    fields.push('activatedAt = ?');
    values.push(updates.activatedAt);
  }
  if (updates.lastAccessedAt !== undefined) {
    fields.push('lastAccessedAt = ?');
    values.push(updates.lastAccessedAt);
  }
  if (updates.expiresAt !== undefined) {
    fields.push('expiresAt = ?');
    values.push(updates.expiresAt);
  }

  if (fields.length > 0) {
    values.push(id);
    db.prepare(`UPDATE access_invites SET ${fields.join(', ')} WHERE id = ?`).run(...values);
    writeAccessVault();
  }
  return getInviteByIdDb(id);
}

export function incrementInviteBlockedAttemptsDb(id: string): void {
  db.prepare(`UPDATE access_invites SET blockedAttempts = blockedAttempts + 1 WHERE id = ?`).run(id);
  writeAccessVault();
}

export function deleteInviteDb(id: string): void {
  db.prepare(`DELETE FROM access_sessions WHERE inviteId = ?`).run(id);
  db.prepare(`DELETE FROM access_invites WHERE id = ?`).run(id);
  writeAccessVault();
}

export function createAccessSessionDb(params: {
  role: 'owner' | 'guest';
  inviteId?: string | null;
  deviceFingerprint?: string | null;
  expiresAt?: string | null;
}): string {
  const token = `nxs_${crypto.randomBytes(24).toString('base64url')}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO access_sessions (token, role, inviteId, deviceFingerprint, createdAt, expiresAt) VALUES (?, ?, ?, ?, ?, ?)`
  ).run(token, params.role, params.inviteId || null, params.deviceFingerprint || null, now, params.expiresAt || null);
  return token;
}

export function getAccessSessionDb(token: string): {
  token: string;
  role: 'owner' | 'guest';
  inviteId: string | null;
  deviceFingerprint: string | null;
  createdAt: string;
  expiresAt: string | null;
} | null {
  if (!token) return null;
  const row = db.prepare(`SELECT * FROM access_sessions WHERE token = ?`).get(token) as any;
  return row || null;
}

export function deleteAccessSessionDb(token: string): void {
  if (!token) return;
  db.prepare(`DELETE FROM access_sessions WHERE token = ?`).run(token);
}

// ============================================================================
// Semantic Vector Long-Term Memory
// ============================================================================
export function computeLocalSemanticVector(text: string): number[] {
  const dims = 128;
  const vec = new Array<number>(dims).fill(0);
  const clean = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097F\s]/g, ' ')
    .trim();
  if (!clean) return vec;

  const words = clean.split(/\s+/).filter(Boolean);
  const addFeature = (feat: string, weight: number) => {
    let h = 2166136261;
    for (let i = 0; i < feat.length; i++) {
      h ^= feat.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    const idx = Math.abs(h) % dims;
    const sign = (h & 1) === 0 ? 1 : -1;
    vec[idx] += sign * weight;
  };

  for (const w of words) {
    addFeature(`w:${w}`, 1.0);
    if (w.length >= 4) {
      for (let i = 0; i <= w.length - 3; i++) {
        addFeature(`tri:${w.slice(i, i + 3)}`, 0.45);
      }
    }
  }
  for (let i = 0; i < words.length - 1; i++) {
    addFeature(`bi:${words[i]}_${words[i + 1]}`, 0.8);
  }

  let norm = 0;
  for (let i = 0; i < dims; i++) norm += vec[i] * vec[i];
  norm = Math.sqrt(norm) || 1;
  return vec.map((v) => Number((v / norm).toFixed(6)));
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length === 0 || a.length !== b.length) {
    return 0;
  }
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  return denom > 0 ? dot / denom : 0;
}

function mapMemoryRow(row: any) {
  return {
    id: row.id,
    userId: row.userId,
    title: row.title,
    content: row.content,
    category: row.category,
    tags: safeJsonParse<string[]>(row.tags, []),
    source: row.source,
    status: row.status,
    verificationStatus: row.verificationStatus,
    confidence: Number(row.confidence || 0.9),
    tier: row.tier || 'long_term',
    resolutionStatus: row.resolutionStatus || 'active',
    projectName: row.projectName || undefined,
    personalityId: row.personalityId || 'shared',
    embedding: safeJsonParse<number[] | undefined>(row.embedding, undefined),
    embeddingModel: row.embeddingModel || undefined,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    lastRecalledAt: row.lastRecalledAt || null,
    recallCount: Number(row.recallCount || 0),
  };
}

export function listMemories(filter?: {
  tier?: string;
  category?: string;
  personalityId?: string;
  status?: string;
}) {
  const clauses: string[] = [];
  const params: any[] = [];
  if (filter?.tier) {
    clauses.push('tier = ?');
    params.push(filter.tier);
  }
  if (filter?.category) {
    clauses.push('category = ?');
    params.push(filter.category);
  }
  if (filter?.personalityId) {
    clauses.push('personalityId = ?');
    params.push(filter.personalityId);
  }
  if (filter?.status) {
    clauses.push('status = ?');
    params.push(filter.status);
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db.prepare(`SELECT * FROM memories ${where} ORDER BY updatedAt DESC LIMIT 250`).all(...params);
  return rows.map(mapMemoryRow);
}

export function getMemoryByIdDb(id: string) {
  const row = db.prepare(`SELECT * FROM memories WHERE id = ?`).get(id);
  return row ? mapMemoryRow(row) : null;
}

export function upsertMemory(mem: {
  id: string;
  userId?: string;
  title: string;
  content: string;
  category?: string;
  tags?: string[];
  source?: string;
  status?: string;
  verificationStatus?: string;
  confidence?: number;
  tier?: string;
  resolutionStatus?: string;
  projectName?: string;
  personalityId?: string;
  embedding?: number[];
  embeddingModel?: string;
}) {
  const now = new Date().toISOString();
  const vector = Array.isArray(mem.embedding)
    ? mem.embedding
    : computeLocalSemanticVector(`${mem.title}\n${mem.content}`);
  const model = mem.embeddingModel || 'local-semantic-v1';

  db.prepare(
    `INSERT INTO memories (id, userId, title, content, category, tags, source, status, verificationStatus, confidence, tier, resolutionStatus, projectName, personalityId, embedding, embeddingModel, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       title = excluded.title,
       content = excluded.content,
       category = excluded.category,
       tags = excluded.tags,
       status = excluded.status,
       verificationStatus = excluded.verificationStatus,
       confidence = excluded.confidence,
       tier = excluded.tier,
       resolutionStatus = excluded.resolutionStatus,
       projectName = excluded.projectName,
       personalityId = excluded.personalityId,
       embedding = excluded.embedding,
       embeddingModel = excluded.embeddingModel,
       updatedAt = excluded.updatedAt`
  ).run(
    mem.id,
    mem.userId || 'bhavik-core',
    mem.title,
    mem.content,
    mem.category || 'Active',
    JSON.stringify(mem.tags || []),
    mem.source || 'Automatic',
    mem.status || 'Active',
    mem.verificationStatus || 'AIExtracted',
    Number(mem.confidence ?? 0.9),
    mem.tier || 'long_term',
    mem.resolutionStatus || 'active',
    mem.projectName || null,
    mem.personalityId || 'shared',
    JSON.stringify(vector),
    model,
    now,
    now
  );

  const row = db.prepare(`SELECT * FROM memories WHERE id = ?`).get(mem.id);
  return mapMemoryRow(row);
}

export function listMemoriesMissingGeminiEmbeddingDb(limit: number = 25) {
  const rows = db
    .prepare(`SELECT * FROM memories WHERE embeddingModel IS NULL OR embeddingModel = 'local-semantic-v1' ORDER BY updatedAt DESC LIMIT ?`)
    .all(limit);
  return rows.map(mapMemoryRow);
}

export function updateMemoryEmbeddingDb(id: string, vector: number[], modelUsed: string): void {
  db.prepare(`UPDATE memories SET embedding = ?, embeddingModel = ?, updatedAt = ? WHERE id = ?`).run(
    JSON.stringify(vector),
    modelUsed,
    new Date().toISOString(),
    id
  );
}

export function searchMemoriesSemantic(queryVector: number[], limit: number = 8, queryText: string = '') {
  const all = listMemories();
  const qLower = queryText.toLowerCase();
  const qTokens = qLower.split(/\s+/).filter((t) => t.length > 2);

  const scored = all.map((m) => {
    let vecSim = 0;
    if (Array.isArray(m.embedding) && m.embedding.length === queryVector.length) {
      vecSim = cosineSimilarity(queryVector, m.embedding);
    } else if (queryText) {
      const localQueryVec = computeLocalSemanticVector(queryText);
      const localMemVec = computeLocalSemanticVector(`${m.title} ${m.content}`);
      vecSim = cosineSimilarity(localQueryVec, localMemVec);
    }

    const hay = `${m.title} ${m.content} ${(m.tags || []).join(' ')}`.toLowerCase();
    let lexHits = 0;
    for (const tok of qTokens) {
      if (hay.includes(tok)) lexHits++;
    }
    const lexBoost = qTokens.length > 0 ? (lexHits / qTokens.length) * 0.35 : 0;
    const score = vecSim * 0.75 + lexBoost;
    return { memory: m, score };
  });

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((item) => ({ ...item.memory, semanticScore: Number(item.score.toFixed(4)) }));
}

// ============================================================================
// Cognitive Briefings & Research Loops
// ============================================================================
function mapBriefingRow(row: any) {
  return {
    id: row.id,
    windowType: row.windowType,
    briefingDate: row.briefingDate,
    title: row.title,
    executiveSummary: row.executiveSummary,
    priorities: safeJsonParse<string[]>(row.priorities, []),
    projectHighlights: safeJsonParse<string[]>(row.projectHighlights, []),
    researchHighlights: safeJsonParse<string[]>(row.researchHighlights, []),
    suggestedActions: safeJsonParse<string[]>(row.suggestedActions, []),
    modelUsed: row.modelUsed || undefined,
    dismissed: Boolean(row.dismissed),
    createdAt: row.createdAt,
  };
}

export function createBriefingDb(input: {
  windowType: 'morning' | 'evening' | 'on_demand';
  briefingDate: string;
  title: string;
  executiveSummary: string;
  priorities: string[];
  projectHighlights: string[];
  researchHighlights: string[];
  suggestedActions: string[];
  modelUsed?: string;
}) {
  const id = `brief_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO cognitive_briefings (id, windowType, briefingDate, title, executiveSummary, priorities, projectHighlights, researchHighlights, suggestedActions, modelUsed, dismissed, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(
    id,
    input.windowType,
    input.briefingDate,
    input.title,
    input.executiveSummary,
    JSON.stringify(input.priorities || []),
    JSON.stringify(input.projectHighlights || []),
    JSON.stringify(input.researchHighlights || []),
    JSON.stringify(input.suggestedActions || []),
    input.modelUsed || null,
    now
  );
  const row = db.prepare(`SELECT * FROM cognitive_briefings WHERE id = ?`).get(id);
  return mapBriefingRow(row);
}

export function listBriefingsDb(limit: number = 25) {
  const rows = db.prepare(`SELECT * FROM cognitive_briefings ORDER BY createdAt DESC LIMIT ?`).all(limit);
  return rows.map(mapBriefingRow);
}

export function dismissBriefingDb(id: string): void {
  db.prepare(`UPDATE cognitive_briefings SET dismissed = 1 WHERE id = ?`).run(id);
}

function mapFindingRow(row: any, loopTopic?: string) {
  return {
    id: row.id,
    loopId: row.loopId,
    loopTopic: loopTopic || row.loopTopic,
    headline: row.headline,
    synthesis: row.synthesis,
    architectureTakeaways: safeJsonParse<string[]>(row.architectureTakeaways, []),
    sources: safeJsonParse<Array<{ title: string; url: string }>>(row.sources, []),
    savedMemoryId: row.savedMemoryId || null,
    createdAt: row.createdAt,
  };
}

function mapResearchLoopRow(row: any) {
  const findingRows = db
    .prepare(`SELECT * FROM research_findings WHERE loopId = ? ORDER BY createdAt DESC LIMIT 10`)
    .all(row.id) as any[];
  return {
    id: row.id,
    topic: row.topic,
    objective: row.objective || '',
    intervalMinutes: Number(row.intervalMinutes || 180),
    autoArchiveToMemory: Boolean(row.autoArchiveToMemory),
    status: row.status,
    runCount: Number(row.runCount || 0),
    lastRunAt: row.lastRunAt || null,
    nextRunAt: row.nextRunAt || null,
    lastError: row.lastError || null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    findings: findingRows.map((f) => mapFindingRow(f, row.topic)),
  };
}

export function createResearchLoopDb(input: {
  topic: string;
  objective?: string;
  intervalMinutes?: number;
  autoArchiveToMemory?: boolean;
}) {
  const id = `loop_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const now = new Date().toISOString();
  const interval = Math.max(15, Number(input.intervalMinutes || 180));
  const nextRunAt = new Date(Date.now() + interval * 60000).toISOString();

  db.prepare(
    `INSERT INTO research_loops (id, topic, objective, intervalMinutes, autoArchiveToMemory, status, runCount, nextRunAt, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, 'active', 0, ?, ?, ?)`
  ).run(
    id,
    input.topic,
    input.objective || '',
    interval,
    input.autoArchiveToMemory === false ? 0 : 1,
    nextRunAt,
    now,
    now
  );
  return getResearchLoopByIdDb(id)!;
}

export function listResearchLoopsDb() {
  const rows = db.prepare(`SELECT * FROM research_loops ORDER BY updatedAt DESC`).all();
  return rows.map(mapResearchLoopRow);
}

export function getResearchLoopByIdDb(id: string) {
  const row = db.prepare(`SELECT * FROM research_loops WHERE id = ?`).get(id);
  return row ? mapResearchLoopRow(row) : null;
}

export function updateResearchLoopDb(
  id: string,
  updates: Partial<{
    topic: string;
    objective: string;
    intervalMinutes: number;
    autoArchiveToMemory: boolean;
    status: string;
    lastRunAt: string | null;
    nextRunAt: string | null;
    lastError: string | null;
  }>
) {
  const fields: string[] = [];
  const values: any[] = [];
  if (updates.topic !== undefined) {
    fields.push('topic = ?');
    values.push(updates.topic);
  }
  if (updates.objective !== undefined) {
    fields.push('objective = ?');
    values.push(updates.objective);
  }
  if (updates.intervalMinutes !== undefined) {
    fields.push('intervalMinutes = ?');
    values.push(updates.intervalMinutes);
  }
  if (updates.autoArchiveToMemory !== undefined) {
    fields.push('autoArchiveToMemory = ?');
    values.push(updates.autoArchiveToMemory ? 1 : 0);
  }
  if (updates.status !== undefined) {
    fields.push('status = ?');
    values.push(updates.status);
  }
  if (updates.lastRunAt !== undefined) {
    fields.push('lastRunAt = ?');
    values.push(updates.lastRunAt);
  }
  if (updates.nextRunAt !== undefined) {
    fields.push('nextRunAt = ?');
    values.push(updates.nextRunAt);
  }
  if (updates.lastError !== undefined) {
    fields.push('lastError = ?');
    values.push(updates.lastError);
  }

  fields.push('updatedAt = ?');
  values.push(new Date().toISOString());
  values.push(id);

  db.prepare(`UPDATE research_loops SET ${fields.join(', ')} WHERE id = ?`).run(...values);
  return getResearchLoopByIdDb(id);
}

export function deleteResearchLoopDb(id: string): void {
  db.prepare(`DELETE FROM research_findings WHERE loopId = ?`).run(id);
  db.prepare(`DELETE FROM research_loops WHERE id = ?`).run(id);
}

export function listDueResearchLoopsDb() {
  const now = new Date().toISOString();
  const rows = db
    .prepare(`SELECT * FROM research_loops WHERE status = 'active' AND (nextRunAt IS NULL OR nextRunAt <= ?) ORDER BY nextRunAt ASC LIMIT 5`)
    .all(now);
  return rows.map(mapResearchLoopRow);
}

export function recordResearchLoopFindingDb(input: {
  loopId: string;
  headline: string;
  synthesis: string;
  architectureTakeaways: string[];
  sources: { title: string; url: string }[];
  savedMemoryId: string | null;
  intervalMinutes: number;
}) {
  const id = `find_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const now = new Date().toISOString();
  const nextRunAt = new Date(Date.now() + Math.max(15, input.intervalMinutes) * 60000).toISOString();

  db.prepare(
    `INSERT INTO research_findings (id, loopId, headline, synthesis, architectureTakeaways, sources, savedMemoryId, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.loopId,
    input.headline,
    input.synthesis,
    JSON.stringify(input.architectureTakeaways || []),
    JSON.stringify(input.sources || []),
    input.savedMemoryId,
    now
  );

  db.prepare(
    `UPDATE research_loops SET status = 'active', runCount = runCount + 1, lastRunAt = ?, nextRunAt = ?, lastError = NULL, updatedAt = ? WHERE id = ?`
  ).run(now, nextRunAt, now, input.loopId);

  const row = db.prepare(`SELECT * FROM research_findings WHERE id = ?`).get(id);
  return mapFindingRow(row);
}

export function listRecentResearchFindingsDb(limit: number = 10) {
  const rows = db
    .prepare(
      `SELECT rf.*, rl.topic AS loopTopic
       FROM research_findings rf
       LEFT JOIN research_loops rl ON rf.loopId = rl.id
       ORDER BY rf.createdAt DESC LIMIT ?`
    )
    .all(limit) as any[];
  return rows.map((r) => mapFindingRow(r, r.loopTopic));
}

// ============================================================================
// News Articles, Personality Knowledge, Custom Videos, Audit Logs, Snapshots
// ============================================================================
export function listNewsDb(category?: string, query?: string) {
  let rows = db.prepare(`SELECT * FROM news_articles ORDER BY publishedAt DESC LIMIT 100`).all() as any[];
  if (category && category !== 'All') {
    rows = rows.filter((r) => String(r.category).toLowerCase() === category.toLowerCase());
  }
  if (query && query.trim()) {
    const q = query.trim().toLowerCase();
    rows = rows.filter(
      (r) =>
        String(r.headline).toLowerCase().includes(q) ||
        String(r.summary).toLowerCase().includes(q) ||
        String(r.category).toLowerCase().includes(q)
    );
  }
  return rows.map((r) => ({
    id: r.id,
    headline: r.headline,
    summary: r.summary,
    whyItMatters: r.whyItMatters || '',
    category: r.category,
    confidenceStatus: r.confidenceStatus,
    crossCheckCount: Number(r.crossCheckCount || 1),
    publishedAt: r.publishedAt,
    eventTime: r.eventTime || r.publishedAt,
    sourceLinks: safeJsonParse<any[]>(r.sourceLinks, []),
  }));
}

export function upsertNewsArticlesDb(articles: any[]): { added: number; updated: number } {
  let added = 0;
  let updated = 0;
  const now = new Date().toISOString();
  for (const a of articles) {
    const existing = db.prepare(`SELECT id FROM news_articles WHERE id = ?`).get(a.id);
    db.prepare(
      `INSERT INTO news_articles (id, headline, summary, whyItMatters, category, confidenceStatus, crossCheckCount, publishedAt, eventTime, sourceLinks, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         headline = excluded.headline,
         summary = excluded.summary,
         whyItMatters = excluded.whyItMatters,
         confidenceStatus = excluded.confidenceStatus,
         crossCheckCount = excluded.crossCheckCount,
         publishedAt = excluded.publishedAt,
         eventTime = excluded.eventTime,
         sourceLinks = excluded.sourceLinks`
    ).run(
      a.id,
      a.headline,
      a.summary,
      a.whyItMatters || '',
      a.category || 'World',
      a.confidenceStatus || 'CONFIRMED',
      Number(a.crossCheckCount || 1),
      a.publishedAt || now,
      a.eventTime || a.publishedAt || now,
      JSON.stringify(a.sourceLinks || []),
      now
    );
    if (existing) updated++;
    else added++;
  }
  return { added, updated };
}

export function listPersonalityKnowledgeDb(personalityId: string, limit: number = 12) {
  const rows = db
    .prepare(`SELECT * FROM personality_knowledge WHERE lower(personalityId) = lower(?) ORDER BY retrievedAt DESC LIMIT ?`)
    .all(personalityId, limit) as any[];
  return rows;
}

export function upsertPersonalityKnowledgeDb(entry: {
  id: string;
  personalityId: string;
  layer?: string;
  topic: string;
  summary: string;
  verificationStatus?: string;
  sourceDate?: string;
  publishedAt?: string;
  sourceUrl?: string;
  sourceTitle?: string;
}) {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO personality_knowledge (id, personalityId, layer, topic, summary, verificationStatus, sourceDate, publishedAt, retrievedAt, sourceUrl, sourceTitle)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET summary = excluded.summary, retrievedAt = excluded.retrievedAt`
  ).run(
    entry.id,
    entry.personalityId.toLowerCase(),
    entry.layer || 'knowledge_update',
    entry.topic,
    entry.summary,
    entry.verificationStatus || 'CONFIRMED',
    entry.sourceDate || now.slice(0, 10),
    entry.publishedAt || now,
    now,
    entry.sourceUrl || '',
    entry.sourceTitle || ''
  );
}

export function recordKnowledgeLogDb(log: {
  personalityId: string;
  status: string;
  message: string;
  itemsAdded?: number;
  itemsUpdated?: number;
}) {
  const id = `klog_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO knowledge_logs (id, personalityId, status, message, itemsAdded, itemsUpdated, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(id, log.personalityId, log.status, log.message, Number(log.itemsAdded || 0), Number(log.itemsUpdated || 0), now);
}

export function listKnowledgeLogsDb(limit: number = 25) {
  return db.prepare(`SELECT * FROM knowledge_logs ORDER BY createdAt DESC LIMIT ?`).all(limit);
}

export function listCustomVideosDb() {
  const rows = db.prepare(`SELECT * FROM custom_videos ORDER BY updatedAt DESC`).all() as Array<any>;
  return rows.map((r) => ({
    characterId: String(r.characterId),
    slot: String(r.slot),
    fileName: String(r.fileName),
    mimeType: String(r.mimeType),
    mediaType: (r.mediaType === 'image' || String(r.mimeType || '').startsWith('image/') ? 'image' : 'video') as 'image' | 'video',
    urlPath: String(r.urlPath),
    updatedAt: String(r.updatedAt),
  }));
}

export function upsertCustomVideoDb(entry: {
  characterId: string;
  slot: string;
  fileName: string;
  mimeType: string;
  mediaType?: 'image' | 'video';
  urlPath: string;
}) {
  const now = new Date().toISOString();
  const resolvedMediaType = entry.mediaType || (entry.mimeType.startsWith('image/') ? 'image' : 'video');
  db.prepare(
    `INSERT INTO custom_videos (characterId, slot, fileName, mimeType, mediaType, urlPath, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(characterId, slot) DO UPDATE SET
       fileName = excluded.fileName,
       mimeType = excluded.mimeType,
       mediaType = excluded.mediaType,
       urlPath = excluded.urlPath,
       updatedAt = excluded.updatedAt`
  ).run(entry.characterId, entry.slot, entry.fileName, entry.mimeType, resolvedMediaType, entry.urlPath, now);
}

export function deleteCustomVideoDb(characterId: string, slot: string) {
  db.prepare(`DELETE FROM custom_videos WHERE characterId = ? AND slot = ?`).run(characterId, slot);
}

export function recordAuditLogDb(entry: {
  actionType: string;
  target?: string;
  description?: string;
  status?: string;
  metadata?: any;
}) {
  const id = `aud_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO audit_logs (id, actionType, target, description, status, metadata, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    entry.actionType,
    entry.target || '',
    entry.description || '',
    entry.status || 'completed',
    JSON.stringify(entry.metadata || {}),
    now
  );
  return { id, ...entry, createdAt: now };
}

export function listAuditLogsDb(limit: number = 50) {
  const rows = db.prepare(`SELECT * FROM audit_logs ORDER BY createdAt DESC LIMIT ?`).all(limit) as any[];
  return rows.map((r) => ({
    ...r,
    metadata: safeJsonParse(r.metadata, {}),
  }));
}

export function saveSnapshotDb(label: string, payload: any) {
  const id = `snap_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const now = new Date().toISOString();
  db.prepare(`INSERT INTO snapshots (id, label, payload, createdAt) VALUES (?, ?, ?, ?)`).run(
    id,
    label,
    JSON.stringify(payload || {}),
    now
  );
  return { id, label, createdAt: now };
}

export function listSnapshotsDb(limit: number = 25) {
  const rows = db.prepare(`SELECT id, label, createdAt FROM snapshots ORDER BY createdAt DESC LIMIT ?`).all(limit);
  return rows;
}
