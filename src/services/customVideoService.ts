import { apiFetch } from "./accessService";

export type AvatarCharacterId = "realistic" | "purple" | "pink";
export type VideoSlot = "looking" | "thinking" | "talking" | "kiss" | "crying" | "angry";

export interface CustomVideoEntry {
  characterId: AvatarCharacterId;
  slot: VideoSlot;
  fileName: string;
  mimeType: string;
  mediaType?: "image" | "video";
  urlPath: string;
  updatedAt?: string;
}

interface StoredMediaBackupRecord {
  key: string;
  characterId: AvatarCharacterId;
  slot: VideoSlot;
  fileName: string;
  mimeType: string;
  mediaType: "image" | "video";
  dataUrl: string;
  updatedAt: string;
}

export const VIDEO_SLOTS: Array<{ id: VideoSlot; label: string; desc: string }> = [
  { id: "looking", label: "Looking / Idle", desc: "Shown continuously when listening or idle" },
  { id: "thinking", label: "Thinking", desc: "Shown while processing or thinking" },
  { id: "talking", label: "Talking", desc: "Shown ONLY while actively speaking audio" },
  { id: "kiss", label: "Flying Kiss", desc: "Shown during kiss interaction" },
  { id: "crying", label: "Crying / Sad", desc: "Shown when sad or crying emotion triggers" },
  { id: "angry", label: "Angry", desc: "Shown when angry mood or vocal tone triggers" },
];

export const DEFAULT_VIDEO_URLS: Record<VideoSlot, string> = {
  looking: "/videos/continous_looking.mp4",
  thinking: "/videos/thinking.mp4",
  talking: "/videos/talking.mp4",
  kiss: "/videos/kiss.mp4",
  crying: "/videos/continous_looking.mp4",
  angry: "/videos/continous_looking.mp4",
};

const ACTIVE_CHAR_KEY = "nexa_active_avatar_character";
const IDB_NAME = "nexa_avatar_media_backup_v1";
const IDB_STORE = "media";

export function isImageMedia(entry?: Pick<CustomVideoEntry, "mediaType" | "mimeType" | "urlPath"> | null): boolean {
  if (!entry) return false;
  if (entry.mediaType === "image") return true;
  if (entry.mimeType?.toLowerCase().startsWith("image/")) return true;
  if (entry.urlPath?.startsWith("data:image/")) return true;
  return /\.(png|jpe?g|webp|gif)(\?|$)/i.test(entry.urlPath || "");
}

function openBackupDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: "key" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGetAllBackups(): Promise<StoredMediaBackupRecord[]> {
  const db = await openBackupDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readonly");
      const store = tx.objectStore(IDB_STORE);
      const req = store.getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

async function idbPutBackup(record: StoredMediaBackupRecord): Promise<void> {
  const db = await openBackupDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbDeleteBackup(characterId: AvatarCharacterId, slot: VideoSlot): Promise<void> {
  const db = await openBackupDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).delete(`${characterId}:${slot}`);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function getActiveCharacter(): AvatarCharacterId {
  if (typeof window === "undefined") return "realistic";
  const saved = sessionStorage.getItem(ACTIVE_CHAR_KEY) || localStorage.getItem(ACTIVE_CHAR_KEY);
  if (saved === "purple" || saved === "pink" || saved === "realistic") {
    return saved;
  }
  return "realistic";
}

export function resetDefaultCharacterToRealistic(): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(ACTIVE_CHAR_KEY, "realistic");
    localStorage.setItem(ACTIVE_CHAR_KEY, "realistic");
    window.dispatchEvent(
      new CustomEvent("nexa-custom-videos-updated", { detail: { characterId: "realistic" } })
    );
  } catch {}
}

export function setActiveCharacter(characterId: AvatarCharacterId): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(ACTIVE_CHAR_KEY, characterId);
    localStorage.setItem(ACTIVE_CHAR_KEY, characterId);
    window.dispatchEvent(new CustomEvent("nexa-custom-videos-updated", { detail: { characterId } }));
  } catch {}
}

let isHealingFromBackup = false;

export async function fetchCustomVideos(): Promise<CustomVideoEntry[]> {
  let serverVideos: CustomVideoEntry[] = [];
  let serverReachable = false;

  try {
    const res = await apiFetch("/api/custom-videos");
    if (res.ok) {
      serverReachable = true;
      const data = await res.json();
      serverVideos = Array.isArray(data?.videos)
        ? data.videos.map((v: CustomVideoEntry) => ({
            ...v,
            mediaType: v.mediaType || (v.mimeType?.startsWith("image/") ? "image" : "video"),
          }))
        : [];
    }
  } catch {
    serverVideos = [];
  }

  const backups = await idbGetAllBackups();
  const mergedMap = new Map<string, CustomVideoEntry>();
  for (const v of serverVideos) {
    mergedMap.set(`${v.characterId}:${v.slot}`, v);
  }

  const missingOnServer: StoredMediaBackupRecord[] = [];
  for (const b of backups) {
    const key = `${b.characterId}:${b.slot}`;
    if (!mergedMap.has(key)) {
      mergedMap.set(key, {
        characterId: b.characterId,
        slot: b.slot,
        fileName: b.fileName,
        mimeType: b.mimeType,
        mediaType: b.mediaType,
        urlPath: b.dataUrl,
        updatedAt: b.updatedAt,
      });
      if (serverReachable) {
        missingOnServer.push(b);
      }
    }
  }

  // Silently re-sync missing backups onto server in background so disk stays hydrated
  if (missingOnServer.length > 0 && !isHealingFromBackup) {
    isHealingFromBackup = true;
    void (async () => {
      try {
        for (const item of missingOnServer) {
          await apiFetch("/api/custom-videos", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              characterId: item.characterId,
              slot: item.slot,
              dataUrl: item.dataUrl,
            }),
          }).catch(() => {});
        }
      } finally {
        isHealingFromBackup = false;
      }
    })();
  }

  return Array.from(mergedMap.values());
}

export async function uploadCustomVideo(
  characterId: AvatarCharacterId,
  slot: VideoSlot,
  file: File
): Promise<CustomVideoEntry> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read media file."));
    reader.readAsDataURL(file);
  });

  const mimeType = file.type || (dataUrl.match(/^data:([^;]+);/)?.[1] || "video/mp4");
  const mediaType: "image" | "video" = mimeType.toLowerCase().startsWith("image/") ? "image" : "video";
  const updatedAt = new Date().toISOString();

  await idbPutBackup({
    key: `${characterId}:${slot}`,
    characterId,
    slot,
    fileName: file.name || `${characterId}_${slot}`,
    mimeType,
    mediaType,
    dataUrl,
    updatedAt,
  });

  const res = await apiFetch("/api/custom-videos", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ characterId, slot, dataUrl }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || "Media upload failed");
  }

  const saved: CustomVideoEntry = await res.json();
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("nexa-custom-videos-updated", { detail: saved }));
  }
  return saved;
}

export async function deleteCustomVideo(characterId: AvatarCharacterId, slot: VideoSlot): Promise<void> {
  await idbDeleteBackup(characterId, slot);
  await apiFetch(`/api/custom-videos/${encodeURIComponent(characterId)}/${encodeURIComponent(slot)}`, {
    method: "DELETE",
  });
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("nexa-custom-videos-updated", { detail: { characterId, slot } }));
  }
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ""));
    r.onerror = () => reject(new Error("Could not serialize media"));
    r.readAsDataURL(blob);
  });
}

export async function exportMediaPack(characterFilter?: AvatarCharacterId): Promise<number> {
  const entries = await fetchCustomVideos();
  const filtered = characterFilter
    ? entries.filter((e) => e.characterId === characterFilter)
    : entries;

  const backups = await idbGetAllBackups();
  const backupMap = new Map(backups.map((b) => [b.key, b]));

  const items: StoredMediaBackupRecord[] = [];
  for (const entry of filtered) {
    const key = `${entry.characterId}:${entry.slot}`;
    const cached = backupMap.get(key);
    let dataUrl = cached?.dataUrl || (entry.urlPath.startsWith("data:") ? entry.urlPath : "");
    if (!dataUrl && entry.urlPath) {
      try {
        const resp = await fetch(entry.urlPath);
        if (resp.ok) {
          dataUrl = await blobToDataUrl(await resp.blob());
        }
      } catch {}
    }
    if (dataUrl) {
      items.push({
        key,
        characterId: entry.characterId,
        slot: entry.slot,
        fileName: entry.fileName,
        mimeType: entry.mimeType,
        mediaType: isImageMedia(entry) ? "image" : "video",
        dataUrl,
        updatedAt: entry.updatedAt || new Date().toISOString(),
      });
    }
  }

  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    characterFilter: characterFilter || "all",
    items,
  };

  const blob = new Blob([JSON.stringify(payload)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `oliviya-media-pack-${characterFilter || "all"}-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
  return items.length;
}

export async function importMediaPack(file: File): Promise<number> {
  const raw = await file.text();
  const parsed = JSON.parse(raw);
  const items: StoredMediaBackupRecord[] = Array.isArray(parsed?.items) ? parsed.items : [];
  let restored = 0;

  for (const item of items) {
    if (!item?.characterId || !item?.slot || !item?.dataUrl) continue;
    const mediaType: "image" | "video" = item.mediaType === "image" || String(item.mimeType || "").startsWith("image/")
      ? "image"
      : "video";

    await idbPutBackup({
      key: `${item.characterId}:${item.slot}`,
      characterId: item.characterId,
      slot: item.slot,
      fileName: item.fileName || `${item.characterId}_${item.slot}`,
      mimeType: item.mimeType || (mediaType === "image" ? "image/png" : "video/mp4"),
      mediaType,
      dataUrl: item.dataUrl,
      updatedAt: item.updatedAt || new Date().toISOString(),
    });

    const res = await apiFetch("/api/custom-videos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        characterId: item.characterId,
        slot: item.slot,
        dataUrl: item.dataUrl,
      }),
    });
    if (res.ok) restored++;
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("nexa-custom-videos-updated", { detail: { restored } }));
  }
  return restored;
}
