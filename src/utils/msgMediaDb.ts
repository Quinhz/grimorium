import type { MasterChannelMessage, MesaMsgState, MsgChat } from '../types';

export const MAX_GIF_BYTES = 4 * 1024 * 1024; // 4 MB
export const MAX_GIF_DATA_URL_LEN = Math.ceil((MAX_GIF_BYTES * 4) / 3) + 256;
export const MAX_AUDIO_BYTES = 4 * 1024 * 1024; // 4 MB
export const MAX_AUDIO_DATA_URL_LEN = Math.ceil((MAX_AUDIO_BYTES * 4) / 3) + 256;
export const MAX_REGULAR_IMAGE_LEN = 960000;
export const IDB_MEDIA_PREFIX = 'idb-media:';

const MEDIA_DB_NAME = 'yuki_msg_media_v1';
const MEDIA_STORE_NAME = 'media';

interface StoredMediaRow {
  id: string;
  dataUrl: string;
  size: number;
  mimeType: string;
  updatedAt: number;
}

const memCache = new Map<string, string>();
const reverseCache = new Map<string, string>();
const pendingWrites = new Set<string>();

export function isGifDataUrl(src?: string | null): boolean {
  return typeof src === 'string' && src.startsWith('data:image/gif');
}

export function isAudioDataUrl(src?: string | null): boolean {
  return typeof src === 'string' && src.startsWith('data:audio/');
}

export function isIdbMediaRef(src?: string | null): boolean {
  return typeof src === 'string' && src.startsWith(IDB_MEDIA_PREFIX);
}

export function isValidIncomingMsgImage(src: unknown): src is string {
  if (typeof src !== 'string') return false;
  if (src.startsWith('data:image/gif;base64,')) {
    return src.length <= MAX_GIF_DATA_URL_LEN;
  }
  if (/^data:image\/(?:png|jpe?g|webp|avif);base64,/i.test(src)) {
    return src.length <= MAX_REGULAR_IMAGE_LEN;
  }
  return false;
}

export function isValidIncomingMsgAudio(src: unknown): src is string {
  if (typeof src !== 'string') return false;
  if (src.startsWith('data:audio/')) {
    return src.length <= MAX_AUDIO_DATA_URL_LEN;
  }
  return false;
}

export function sanitizeAudioDuration(val: unknown): number | undefined {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  return Math.min(600, Math.round(n * 10) / 10);
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl.length;
  const b64Len = dataUrl.length - commaIdx - 1;
  return Math.max(0, Math.round((b64Len * 3) / 4));
}

function extractMimeType(dataUrl: string): string {
  const semiIdx = dataUrl.indexOf(';');
  const commaIdx = dataUrl.indexOf(',');
  const end = semiIdx !== -1 && semiIdx < commaIdx ? semiIdx : commaIdx;
  if (end <= 5) return 'application/octet-stream';
  return dataUrl.slice(5, end) || 'application/octet-stream';
}

function computeFastMediaId(dataUrl: string, prefix = 'med'): string {
  const len = dataUrl.length;
  let h1 = 2166136261 >>> 0;
  let h2 = 5381 >>> 0;
  const step = Math.max(1, Math.floor(len / 4096));
  for (let i = 0; i < len; i += step) {
    const c = dataUrl.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 16777619) >>> 0;
    h2 = ((h2 << 5) + h2 + c) >>> 0;
  }
  return `${prefix}_${len.toString(36)}_${h1.toString(36)}_${h2.toString(36)}`;
}

function openMediaDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      const req = indexedDB.open(MEDIA_DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(MEDIA_STORE_NAME)) {
          req.result.createObjectStore(MEDIA_STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onerror = () => resolve(null);
      req.onsuccess = () => resolve(req.result);
    } catch {
      resolve(null);
    }
  });
}

async function putMediaRow(id: string, dataUrl: string): Promise<void> {
  const db = await openMediaDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(MEDIA_STORE_NAME, 'readwrite');
      const row: StoredMediaRow = {
        id,
        dataUrl,
        size: estimateDataUrlBytes(dataUrl),
        mimeType: extractMimeType(dataUrl),
        updatedAt: Date.now(),
      };
      tx.objectStore(MEDIA_STORE_NAME).put(row);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      try {
        db.close();
      } catch {
        // ignore
      }
      resolve();
    }
  });
}

/**
 * Replaces large GIF / audio data URLs with tiny IndexedDB references (`idb-media:<id>`)
 * for localStorage persistence while persisting the payload asynchronously in IndexedDB.
 */
export function offloadMediaForLocalStorage(
  mediaDataUrl?: string
): string | undefined {
  if (!mediaDataUrl) return undefined;
  if (isIdbMediaRef(mediaDataUrl)) return mediaDataUrl;
  const isGif = isGifDataUrl(mediaDataUrl);
  const isAudio = isAudioDataUrl(mediaDataUrl);
  if (!isGif && !isAudio) return mediaDataUrl;

  const existingId = reverseCache.get(mediaDataUrl);
  if (existingId) {
    return `${IDB_MEDIA_PREFIX}${existingId}`;
  }

  const id = computeFastMediaId(mediaDataUrl, isAudio ? 'aud' : 'gif');
  const ref = `${IDB_MEDIA_PREFIX}${id}`;
  memCache.set(ref, mediaDataUrl);
  reverseCache.set(mediaDataUrl, id);

  if (!pendingWrites.has(id)) {
    pendingWrites.add(id);
    void putMediaRow(id, mediaDataUrl).finally(() => {
      pendingWrites.delete(id);
    });
  }

  return ref;
}

export function resolveCachedMedia(src?: string): string | undefined {
  if (!src) return undefined;
  if (!isIdbMediaRef(src)) return src;
  return memCache.get(src);
}

/**
 * For P2P payloads, never transmit an unresolved `idb-media:` placeholder.
 */
export function resolveMediaForP2P(src?: string): string | undefined {
  if (!src) return undefined;
  if (isIdbMediaRef(src)) {
    return memCache.get(src);
  }
  return src;
}

export async function readAllMediaMap(): Promise<Map<string, string>> {
  const result = new Map<string, string>(memCache);
  const db = await openMediaDb();
  if (!db) return result;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(MEDIA_STORE_NAME, 'readonly');
      const req = tx.objectStore(MEDIA_STORE_NAME).getAll();
      req.onerror = () => {
        db.close();
        resolve(result);
      };
      req.onsuccess = () => {
        const rows = (req.result as StoredMediaRow[]) || [];
        for (const row of rows) {
          if (row && typeof row.id === 'string' && typeof row.dataUrl === 'string') {
            const ref = `${IDB_MEDIA_PREFIX}${row.id}`;
            memCache.set(ref, row.dataUrl);
            reverseCache.set(row.dataUrl, row.id);
            result.set(ref, row.dataUrl);
          }
        }
        db.close();
        resolve(result);
      };
    } catch {
      try {
        db.close();
      } catch {
        // ignore
      }
      resolve(result);
    }
  });
}

export function hasPendingMediaRefs(
  chats: MsgChat[],
  mesaState: MesaMsgState,
  channel: MasterChannelMessage[]
): boolean {
  for (const c of chats) {
    for (const m of c.messages) {
      if (isIdbMediaRef(m.imageDataUrl) || isIdbMediaRef(m.audioDataUrl)) return true;
    }
  }
  for (const t of mesaState.threads) {
    for (const m of t.messages) {
      if (isIdbMediaRef(m.imageDataUrl) || isIdbMediaRef(m.audioDataUrl)) return true;
    }
  }
  for (const g of mesaState.groups || []) {
    for (const m of g.messages) {
      if (isIdbMediaRef(m.imageDataUrl) || isIdbMediaRef(m.audioDataUrl)) return true;
    }
  }
  for (const m of channel) {
    if (isIdbMediaRef(m.imageDataUrl) || isIdbMediaRef(m.audioDataUrl)) return true;
  }
  return false;
}

function hydrateMsgFields<T extends { imageDataUrl?: string; audioDataUrl?: string }>(
  m: T,
  mediaMap: Map<string, string>
): { next: T; changed: boolean } {
  let nextImg = m.imageDataUrl;
  let nextAud = m.audioDataUrl;
  let changed = false;
  if (nextImg && isIdbMediaRef(nextImg)) {
    const resolved = mediaMap.get(nextImg);
    if (resolved) {
      nextImg = resolved;
      changed = true;
    }
  }
  if (nextAud && isIdbMediaRef(nextAud)) {
    const resolved = mediaMap.get(nextAud);
    if (resolved) {
      nextAud = resolved;
      changed = true;
    }
  }
  return changed ? { next: { ...m, imageDataUrl: nextImg, audioDataUrl: nextAud }, changed: true } : { next: m, changed: false };
}

export function applyMediaMapToChats(
  chats: MsgChat[],
  mediaMap: Map<string, string>
): { next: MsgChat[]; changed: boolean } {
  let changed = false;
  const next = chats.map((c) => {
    let chatChanged = false;
    const messages = c.messages.map((m) => {
      const res = hydrateMsgFields(m, mediaMap);
      if (res.changed) {
        chatChanged = true;
        changed = true;
      }
      return res.next;
    });
    return chatChanged ? { ...c, messages } : c;
  });
  return { next, changed };
}

export function applyMediaMapToMesaState(
  state: MesaMsgState,
  mediaMap: Map<string, string>
): { next: MesaMsgState; changed: boolean } {
  let changed = false;
  const threads = state.threads.map((t) => {
    let tChanged = false;
    const messages = t.messages.map((m) => {
      const res = hydrateMsgFields(m, mediaMap);
      if (res.changed) {
        tChanged = true;
        changed = true;
      }
      return res.next;
    });
    return tChanged ? { ...t, messages } : t;
  });
  const groups = (state.groups || []).map((g) => {
    let gChanged = false;
    const messages = g.messages.map((m) => {
      const res = hydrateMsgFields(m, mediaMap);
      if (res.changed) {
        gChanged = true;
        changed = true;
      }
      return res.next;
    });
    return gChanged ? { ...g, messages } : g;
  });
  return { next: changed ? { ...state, threads, groups } : state, changed };
}

export function applyMediaMapToChannel(
  channel: MasterChannelMessage[],
  mediaMap: Map<string, string>
): { next: MasterChannelMessage[]; changed: boolean } {
  let changed = false;
  const next = channel.map((m) => {
    const res = hydrateMsgFields(m, mediaMap);
    if (res.changed) changed = true;
    return res.next;
  });
  return { next, changed };
}

export async function readMsgMediaUsage(): Promise<{ bytes: number; count: number }> {
  const db = await openMediaDb();
  if (!db) return { bytes: 0, count: 0 };
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(MEDIA_STORE_NAME, 'readonly');
      const req = tx.objectStore(MEDIA_STORE_NAME).getAll();
      req.onerror = () => {
        db.close();
        resolve({ bytes: 0, count: 0 });
      };
      req.onsuccess = () => {
        const rows = (req.result as StoredMediaRow[]) || [];
        let bytes = 0;
        for (const row of rows) {
          if (row && typeof row.size === 'number') {
            bytes += row.size;
          }
        }
        db.close();
        resolve({ bytes, count: rows.length });
      };
    } catch {
      try {
        db.close();
      } catch {
        // ignore
      }
      resolve({ bytes: 0, count: 0 });
    }
  });
}

export async function clearMsgMediaDb(): Promise<void> {
  memCache.clear();
  reverseCache.clear();
  pendingWrites.clear();
  const db = await openMediaDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(MEDIA_STORE_NAME, 'readwrite');
      tx.objectStore(MEDIA_STORE_NAME).clear();
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      try {
        db.close();
      } catch {
        // ignore
      }
      resolve();
    }
  });
}
