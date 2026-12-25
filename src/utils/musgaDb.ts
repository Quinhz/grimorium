import {
  MUSGA_MAX_TRACK_BYTES,
  MUSGA_PREFS_STORAGE_KEY,
} from '../data/constants';
import type {
  MusgaPlaylist,
  MusgaPrefs,
  MusgaTrack,
  MusgaTrackKind,
  MusgaTrackMeta,
} from '../types';

export async function compressMusgaCover(source: string): Promise<string | undefined> {
  if (!source) return undefined;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const attempts: Array<{ maxDim: number; quality: number }> = [
          { maxDim: 320, quality: 0.82 },
          { maxDim: 240, quality: 0.72 },
          { maxDim: 160, quality: 0.65 },
        ];
        for (const { maxDim, quality } of attempts) {
          const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
          const w = Math.max(1, Math.round((img.width || maxDim) * scale));
          const h = Math.max(1, Math.round((img.height || maxDim) * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(undefined);
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          const out = canvas.toDataURL('image/jpeg', quality);
          if (out.length <= 110000) {
            resolve(out);
            return;
          }
        }
        resolve(undefined);
      } catch {
        resolve(undefined);
      }
    };
    img.onerror = () => resolve(undefined);
    img.src = source;
  });
}

const MUSGA_DB_NAME = 'yuki_musga_v1';
const MUSGA_STORE_NAME = 'tracks';
const MUSGA_PLAYLISTS_DB_NAME = 'yuki_musga_playlists_v1';
const MUSGA_PLAYLISTS_STORE_NAME = 'playlists';
const MUSGA_REMOTE_DB_NAME = 'yuki_musga_remote_cache_v1';
const MUSGA_REMOTE_STORE_NAME = 'remote_tracks';
const MAX_REMOTE_CACHED_TRACKS = 30;

const audioBlobUrlCache = new Map<string, string>();

export function getAudioPlayableUrl(cacheKey: string, dataUrl: string): string {
  if (!dataUrl || !dataUrl.startsWith('data:')) return dataUrl;
  const cached = audioBlobUrlCache.get(cacheKey);
  if (cached) return cached;
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return dataUrl;
    const header = dataUrl.slice(5, commaIdx);
    const semiIdx = header.indexOf(';');
    const mime = semiIdx !== -1 ? header.slice(0, semiIdx) : header || 'audio/mpeg';
    const b64 = dataUrl.slice(commaIdx + 1);
    const binary = atob(b64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: mime });
    const objUrl = URL.createObjectURL(blob);
    audioBlobUrlCache.set(cacheKey, objUrl);
    return objUrl;
  } catch {
    return dataUrl;
  }
}

export const MUSGA_CATEGORIES = [
  'Ambiente',
  'Combate',
  'Tensão',
  'Taberna',
  'Mistério',
  'Vitória',
  'Efeito',
  'Outro',
] as const;

export function loadMusgaPrefs(): MusgaPrefs {
  try {
    const raw = localStorage.getItem(MUSGA_PREFS_STORAGE_KEY);
    if (!raw) return { localVolume: 0.85, muted: false };
    const parsed = JSON.parse(raw) as Partial<MusgaPrefs>;
    const vol = Number(parsed?.localVolume);
    return {
      localVolume: Number.isFinite(vol) ? Math.max(0, Math.min(1, vol)) : 0.85,
      muted: Boolean(parsed?.muted),
    };
  } catch {
    return { localVolume: 0.85, muted: false };
  }
}

export function saveMusgaPrefs(prefs: MusgaPrefs): void {
  try {
    localStorage.setItem(MUSGA_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

function openMusgaDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      const req = indexedDB.open(MUSGA_DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(MUSGA_STORE_NAME)) {
          req.result.createObjectStore(MUSGA_STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onerror = () => resolve(null);
      req.onsuccess = () => resolve(req.result);
    } catch {
      resolve(null);
    }
  });
}

export async function musgaDBList(): Promise<MusgaTrack[]> {
  const db = await openMusgaDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(MUSGA_STORE_NAME, 'readonly');
      const req = tx.objectStore(MUSGA_STORE_NAME).getAll();
      req.onerror = () => {
        db.close();
        resolve([]);
      };
      req.onsuccess = () => {
        const rows = ((req.result as MusgaTrack[]) || []).filter(
          (r) => r && typeof r.id === 'string' && typeof r.audioDataUrl === 'string'
        );
        rows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        db.close();
        resolve(rows);
      };
    } catch {
      try {
        db.close();
      } catch {
        // ignore
      }
      resolve([]);
    }
  });
}

export async function musgaDBPut(track: MusgaTrack): Promise<boolean> {
  const db = await openMusgaDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(MUSGA_STORE_NAME, 'readwrite');
      tx.objectStore(MUSGA_STORE_NAME).put(track);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      try {
        db.close();
      } catch {
        // ignore
      }
      resolve(false);
    }
  });
}

export async function musgaDBDelete(id: string): Promise<boolean> {
  const db = await openMusgaDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(MUSGA_STORE_NAME, 'readwrite');
      tx.objectStore(MUSGA_STORE_NAME).delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      try {
        db.close();
      } catch {
        // ignore
      }
      resolve(false);
    }
  });
}

export async function musgaDBClear(): Promise<void> {
  const db = await openMusgaDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(MUSGA_STORE_NAME, 'readwrite');
        tx.objectStore(MUSGA_STORE_NAME).clear();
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
  await musgaRemoteCacheClear();
}

interface RemoteCachedRow {
  track: MusgaTrack;
  cachedAt: number;
}

function openMusgaRemoteDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      const req = indexedDB.open(MUSGA_REMOTE_DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(MUSGA_REMOTE_STORE_NAME)) {
          req.result.createObjectStore(MUSGA_REMOTE_STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onerror = () => resolve(null);
      req.onsuccess = () => resolve(req.result);
    } catch {
      resolve(null);
    }
  });
}

export async function musgaRemoteCacheList(): Promise<MusgaTrack[]> {
  const db = await openMusgaRemoteDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(MUSGA_REMOTE_STORE_NAME, 'readonly');
      const req = tx.objectStore(MUSGA_REMOTE_STORE_NAME).getAll();
      req.onerror = () => {
        db.close();
        resolve([]);
      };
      req.onsuccess = () => {
        const rows = ((req.result as Array<RemoteCachedRow & { id: string }>) || [])
          .filter(
            (r) =>
              r &&
              r.track &&
              typeof r.track.id === 'string' &&
              typeof r.track.audioDataUrl === 'string'
          )
          .sort((a, b) => (b.cachedAt || 0) - (a.cachedAt || 0));
        db.close();
        resolve(rows.map((r) => r.track));
      };
    } catch {
      try {
        db.close();
      } catch {
        // ignore
      }
      resolve([]);
    }
  });
}

export async function musgaRemoteCachePut(track: MusgaTrack): Promise<boolean> {
  const db = await openMusgaRemoteDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(MUSGA_REMOTE_STORE_NAME, 'readwrite');
      const store = tx.objectStore(MUSGA_REMOTE_STORE_NAME);
      store.put({ id: track.id, track, cachedAt: Date.now() });
      const getAllReq = store.getAll();
      getAllReq.onsuccess = () => {
        const rows = ((getAllReq.result as Array<RemoteCachedRow & { id: string }>) || [])
          .sort((a, b) => (b.cachedAt || 0) - (a.cachedAt || 0));
        if (rows.length > MAX_REMOTE_CACHED_TRACKS) {
          for (const extra of rows.slice(MAX_REMOTE_CACHED_TRACKS)) {
            if (extra?.id && extra.id !== track.id) {
              store.delete(extra.id);
            }
          }
        }
      };
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      try {
        db.close();
      } catch {
        // ignore
      }
      resolve(false);
    }
  });
}

export async function musgaRemoteCacheClear(): Promise<void> {
  const db = await openMusgaRemoteDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(MUSGA_REMOTE_STORE_NAME, 'readwrite');
      tx.objectStore(MUSGA_REMOTE_STORE_NAME).clear();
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

export async function readMusgaStorageUsage(): Promise<{ bytes: number; count: number }> {
  const db = await openMusgaDb();
  if (!db) return { bytes: 0, count: 0 };
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(MUSGA_STORE_NAME, 'readonly');
      const req = tx.objectStore(MUSGA_STORE_NAME).getAll();
      req.onerror = () => {
        db.close();
        resolve({ bytes: 0, count: 0 });
      };
      req.onsuccess = () => {
        const rows = (req.result as MusgaTrack[]) || [];
        let bytes = 0;
        for (const r of rows) {
          if (r && typeof r.size === 'number') {
            bytes += r.size;
          } else if (r && typeof r.audioDataUrl === 'string') {
            bytes += Math.round((r.audioDataUrl.length * 3) / 4);
          }
          if (r && typeof r.coverDataUrl === 'string') {
            bytes += Math.round((r.coverDataUrl.length * 3) / 4);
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

function openMusgaPlaylistsDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      const req = indexedDB.open(MUSGA_PLAYLISTS_DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(MUSGA_PLAYLISTS_STORE_NAME)) {
          req.result.createObjectStore(MUSGA_PLAYLISTS_STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onerror = () => resolve(null);
      req.onsuccess = () => resolve(req.result);
    } catch {
      resolve(null);
    }
  });
}

export async function musgaPlaylistsList(): Promise<MusgaPlaylist[]> {
  const db = await openMusgaPlaylistsDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(MUSGA_PLAYLISTS_STORE_NAME, 'readonly');
      const req = tx.objectStore(MUSGA_PLAYLISTS_STORE_NAME).getAll();
      req.onerror = () => {
        db.close();
        resolve([]);
      };
      req.onsuccess = () => {
        const rows = ((req.result as MusgaPlaylist[]) || []).filter(
          (r) => r && typeof r.id === 'string' && typeof r.name === 'string'
        );
        rows.sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
        db.close();
        resolve(
          rows.map((r) => ({
            ...r,
            description: typeof r.description === 'string' ? r.description : '',
            trackIds: Array.isArray(r.trackIds)
              ? r.trackIds.filter((id): id is string => typeof id === 'string')
              : [],
          }))
        );
      };
    } catch {
      try {
        db.close();
      } catch {
        // ignore
      }
      resolve([]);
    }
  });
}

export async function musgaPlaylistPut(playlist: MusgaPlaylist): Promise<boolean> {
  const db = await openMusgaPlaylistsDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(MUSGA_PLAYLISTS_STORE_NAME, 'readwrite');
      tx.objectStore(MUSGA_PLAYLISTS_STORE_NAME).put(playlist);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      try {
        db.close();
      } catch {
        // ignore
      }
      resolve(false);
    }
  });
}

export async function musgaPlaylistDelete(id: string): Promise<boolean> {
  const db = await openMusgaPlaylistsDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(MUSGA_PLAYLISTS_STORE_NAME, 'readwrite');
      tx.objectStore(MUSGA_PLAYLISTS_STORE_NAME).delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      try {
        db.close();
      } catch {
        // ignore
      }
      resolve(false);
    }
  });
}

export function stripTrackAudio(track: MusgaTrack): MusgaTrackMeta {
  const { audioDataUrl: _omit, ...meta } = track;
  void _omit;
  return meta;
}

export function isValidIncomingMusgaTrack(raw: unknown): raw is MusgaTrack {
  if (!raw || typeof raw !== 'object') return false;
  const t = raw as Partial<MusgaTrack>;
  if (typeof t.id !== 'string' || !t.id) return false;
  if (typeof t.audioDataUrl !== 'string' || !t.audioDataUrl.startsWith('data:audio/')) {
    return false;
  }
  const maxDataUrlLen = Math.ceil((MUSGA_MAX_TRACK_BYTES * 4) / 3) + 1024;
  if (t.audioDataUrl.length > maxDataUrlLen) return false;
  if (t.coverDataUrl && (typeof t.coverDataUrl !== 'string' || !/^data:image\/(?:png|jpe?g|webp|avif|gif);base64,/i.test(t.coverDataUrl) || t.coverDataUrl.length > 140000)) {
    return false;
  }
  return true;
}

export function normalizeIncomingMusgaTrack(t: MusgaTrack): MusgaTrack {
  return {
    id: String(t.id),
    title: String(t.title || 'Faixa sem título').slice(0, 120),
    artist: String(t.artist || '').slice(0, 80),
    category: String(t.category || 'Ambiente').slice(0, 40),
    kind: t.kind === 'sfx' ? 'sfx' : 'music',
    duration: Math.max(0, Number(t.duration) || 0),
    size: Math.max(0, Number(t.size) || 0),
    mimeType: String(t.mimeType || 'audio/mpeg').slice(0, 60),
    coverDataUrl:
      typeof t.coverDataUrl === 'string' &&
      /^data:image\/(?:png|jpe?g|webp|avif|gif);base64,/i.test(t.coverDataUrl) &&
      t.coverDataUrl.length <= 140000
        ? t.coverDataUrl
        : undefined,
    createdAt: Number(t.createdAt) || Date.now(),
    updatedAt: Number(t.updatedAt) || Date.now(),
    audioDataUrl: t.audioDataUrl,
  };
}

function bytesToDataUrl(bytes: Uint8Array, mime: string): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:${mime};base64,${btoa(binary)}`;
}

function readU32BE(buf: Uint8Array, off: number): number {
  return (
    ((buf[off] << 24) | (buf[off + 1] << 16) | (buf[off + 2] << 8) | buf[off + 3]) >>> 0
  );
}

function readSynchsafe(buf: Uint8Array, off: number): number {
  return (
    ((buf[off] & 0x7f) << 21) |
    ((buf[off + 1] & 0x7f) << 14) |
    ((buf[off + 2] & 0x7f) << 7) |
    (buf[off + 3] & 0x7f)
  );
}

function hasMostlyAsciiBytes(bytes: Uint8Array): boolean {
  if (bytes.length === 0) return false;
  let printable = 0;
  let zeroCount = 0;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b === 0) zeroCount++;
    else if ((b >= 0x20 && b <= 0x7e) || b >= 0xc0) printable++;
  }
  return zeroCount === 0 && printable / bytes.length >= 0.8;
}

function isLikelyUtf16LeNoBom(bytes: Uint8Array): boolean {
  if (bytes.length < 4 || bytes.length % 2 !== 0) return false;
  let oddZeros = 0;
  let pairs = 0;
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    if (bytes[i] === 0 && bytes[i + 1] === 0) break;
    pairs++;
    if (bytes[i + 1] === 0 && bytes[i] !== 0) oddZeros++;
  }
  return pairs >= 2 && oddZeros / pairs >= 0.5;
}

function isLikelyUtf16BeNoBom(bytes: Uint8Array): boolean {
  if (bytes.length < 4 || bytes.length % 2 !== 0) return false;
  let evenZeros = 0;
  let pairs = 0;
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    if (bytes[i] === 0 && bytes[i + 1] === 0) break;
    pairs++;
    if (bytes[i] === 0 && bytes[i + 1] !== 0) evenZeros++;
  }
  return pairs >= 2 && evenZeros / pairs >= 0.5;
}

function cleanDecodedText(raw: string): string {
  return raw
    .replace(/^\uFEFF/, '')
    .replace(/\0[\s\S]*$/, '')
    .replace(/[\u0000-\u001F\u007F-\u009F\uFFFD]/g, '')
    .trim();
}

function decodeId3Text(bytes: Uint8Array, encoding: number): string {
  try {
    // Trim trailing null padding pairs/bytes before inspection
    let end = bytes.length;
    while (end > 0 && bytes[end - 1] === 0) end--;
    if (end === 0) return '';
    // Keep even boundary if UTF-16 trailing null was part of last char
    const hasDoubleNull = end < bytes.length && bytes.length - end >= 2;
    const rawTrimmed =
      (encoding === 1 || encoding === 2) && hasDoubleNull && end % 2 === 1
        ? bytes.subarray(0, end + 1)
        : bytes.subarray(0, end);

    if (encoding === 0) {
      // ISO-8859-1 (some tools wrongly put UTF-8 bytes here; prefer UTF-8 if valid non-ASCII)
      const hasHigh = rawTrimmed.some((b) => b >= 0x80);
      if (hasHigh) {
        try {
          const utf8Attempt = cleanDecodedText(
            new TextDecoder('utf-8', { fatal: true }).decode(rawTrimmed)
          );
          if (utf8Attempt) return utf8Attempt;
        } catch {
          // Not valid UTF-8, fall through to Latin-1
        }
      }
      return cleanDecodedText(new TextDecoder('iso-8859-1').decode(rawTrimmed));
    }

    if (encoding === 1) {
      // ID3v2 UTF-16 WITH BOM (0xFF 0xFE = LE, 0xFE 0xFF = BE)
      if (
        rawTrimmed.length >= 2 &&
        rawTrimmed[0] === 0xff &&
        rawTrimmed[1] === 0xfe
      ) {
        return cleanDecodedText(
          new TextDecoder('utf-16le').decode(rawTrimmed.subarray(2))
        );
      }
      if (
        rawTrimmed.length >= 2 &&
        rawTrimmed[0] === 0xfe &&
        rawTrimmed[1] === 0xff
      ) {
        return cleanDecodedText(
          new TextDecoder('utf-16be').decode(rawTrimmed.subarray(2))
        );
      }
      // Missing BOM: never blindly decode ASCII/Latin-1 bytes as UTF-16 (turns into CJK!)
      if (isLikelyUtf16LeNoBom(rawTrimmed)) {
        return cleanDecodedText(new TextDecoder('utf-16le').decode(rawTrimmed));
      }
      if (isLikelyUtf16BeNoBom(rawTrimmed)) {
        return cleanDecodedText(new TextDecoder('utf-16be').decode(rawTrimmed));
      }
      if (hasMostlyAsciiBytes(rawTrimmed)) {
        return cleanDecodedText(new TextDecoder('utf-8').decode(rawTrimmed));
      }
      return '';
    }

    if (encoding === 2) {
      // UTF-16BE without BOM — guard against mis-tagged ASCII/UTF-8 bytes
      if (rawTrimmed.length % 2 !== 0 || hasMostlyAsciiBytes(rawTrimmed)) {
        return cleanDecodedText(new TextDecoder('utf-8').decode(rawTrimmed));
      }
      const decoded = cleanDecodedText(new TextDecoder('utf-16be').decode(rawTrimmed));
      // Extra sanity check: CJK-only output from pure ASCII-range bytes is garbled
      const cjkCount = (decoded.match(/[\u3400-\u9FFF\uF900-\uFAFF]/g) || []).length;
      if (
        decoded.length >= 2 &&
        cjkCount / decoded.length > 0.6 &&
        rawTrimmed.every((b) => b >= 0x20 && b <= 0x7e)
      ) {
        return cleanDecodedText(new TextDecoder('utf-8').decode(rawTrimmed));
      }
      return decoded;
    }

    return cleanDecodedText(new TextDecoder('utf-8').decode(rawTrimmed));
  } catch {
    return '';
  }
}

function findTerminatorEnd(bytes: Uint8Array, start: number, unicode: boolean): number {
  if (!unicode) {
    for (let i = start; i < bytes.length; i++) {
      if (bytes[i] === 0) return i + 1;
    }
    return bytes.length;
  }
  for (let i = start; i + 1 < bytes.length; i += 2) {
    if (bytes[i] === 0 && bytes[i + 1] === 0) return i + 2;
  }
  return bytes.length;
}

interface ExtractedAudioTags {
  title?: string;
  artist?: string;
  rawCoverDataUrl?: string;
}

function extractId3Tags(buf: Uint8Array): ExtractedAudioTags {
  const result: ExtractedAudioTags = {};
  if (buf.length < 10 || buf[0] !== 0x49 || buf[1] !== 0x44 || buf[2] !== 0x33) {
    return result;
  }
  const major = buf[3];
  const flags = buf[5];
  const tagSize = readSynchsafe(buf, 6);
  const tagEnd = Math.min(buf.length, 10 + tagSize);
  let pos = 10;

  if (major >= 3 && (flags & 0x40) !== 0 && pos + 4 <= tagEnd) {
    const extSize = major === 4 ? readSynchsafe(buf, pos) : readU32BE(buf, pos);
    pos += major === 4 ? extSize : 4 + extSize;
  }

  while (pos + (major === 2 ? 6 : 10) <= tagEnd) {
    let frameId = '';
    let frameSize = 0;
    let headerLen = 10;
    if (major === 2) {
      frameId = String.fromCharCode(buf[pos], buf[pos + 1], buf[pos + 2]);
      frameSize = (buf[pos + 3] << 16) | (buf[pos + 4] << 8) | buf[pos + 5];
      headerLen = 6;
    } else {
      frameId = String.fromCharCode(buf[pos], buf[pos + 1], buf[pos + 2], buf[pos + 3]);
      frameSize = major === 4 ? readSynchsafe(buf, pos + 4) : readU32BE(buf, pos + 4);
      headerLen = 10;
    }

    if (!frameId || frameId === '\0\0\0\0' || frameId === '\0\0\0' || frameSize <= 0) {
      break;
    }
    const dataStart = pos + headerLen;
    const dataEnd = Math.min(tagEnd, dataStart + frameSize);
    const frame = buf.subarray(dataStart, dataEnd);

    if ((frameId === 'TIT2' || frameId === 'TT2') && frame.length > 1) {
      result.title = decodeId3Text(frame.subarray(1), frame[0]);
    } else if ((frameId === 'TPE1' || frameId === 'TP1') && frame.length > 1) {
      result.artist = decodeId3Text(frame.subarray(1), frame[0]);
    } else if (frameId === 'APIC' && !result.rawCoverDataUrl && frame.length > 4) {
      const enc = frame[0];
      const mimeEnd = findTerminatorEnd(frame, 1, false);
      const mime = new TextDecoder('ascii')
        .decode(frame.subarray(1, Math.max(1, mimeEnd - 1)))
        .trim()
        .toLowerCase();
      if (mimeEnd < frame.length) {
        // skip 1 byte picture type + description string
        const descStart = mimeEnd + 1;
        const unicode = enc === 1 || enc === 2;
        const imgStart = findTerminatorEnd(frame, descStart, unicode);
        if (imgStart < frame.length) {
          const imgBytes = frame.subarray(imgStart);
          const resolvedMime =
            mime && mime !== '-->' && mime.startsWith('image/')
              ? mime
              : imgBytes[0] === 0x89 && imgBytes[1] === 0x50
              ? 'image/png'
              : 'image/jpeg';
          if (imgBytes.length > 32 && imgBytes.length <= 4 * 1024 * 1024) {
            result.rawCoverDataUrl = bytesToDataUrl(imgBytes, resolvedMime);
          }
        }
      }
    } else if (frameId === 'PIC' && !result.rawCoverDataUrl && frame.length > 6) {
      const enc = frame[0];
      const fmt = String.fromCharCode(frame[1], frame[2], frame[3]).toUpperCase();
      const unicode = enc === 1 || enc === 2;
      const imgStart = findTerminatorEnd(frame, 5, unicode);
      if (imgStart < frame.length) {
        const imgBytes = frame.subarray(imgStart);
        const resolvedMime = fmt === 'PNG' ? 'image/png' : 'image/jpeg';
        if (imgBytes.length > 32 && imgBytes.length <= 4 * 1024 * 1024) {
          result.rawCoverDataUrl = bytesToDataUrl(imgBytes, resolvedMime);
        }
      }
    }

    pos = dataEnd;
  }

  return result;
}

function extractMp4Cover(buf: Uint8Array): string | undefined {
  // Search for 'covr' box in header slice
  if (buf.length < 16) return undefined;
  const limit = Math.min(buf.length - 16, 1024 * 1024);
  for (let i = 4; i < limit; i++) {
    if (
      buf[i] === 0x63 && // c
      buf[i + 1] === 0x6f && // o
      buf[i + 2] === 0x76 && // v
      buf[i + 3] === 0x72 // r
    ) {
      const boxSize = readU32BE(buf, i - 4);
      if (boxSize > 24 && i - 4 + boxSize <= buf.length) {
        const dataBoxStart = i + 4;
        if (
          buf[dataBoxStart + 4] === 0x64 && // d
          buf[dataBoxStart + 5] === 0x61 && // a
          buf[dataBoxStart + 6] === 0x74 && // t
          buf[dataBoxStart + 7] === 0x61 // a
        ) {
          const dataSize = readU32BE(buf, dataBoxStart);
          if (dataSize > 16 && dataBoxStart + dataSize <= buf.length) {
            const typeFlag = readU32BE(buf, dataBoxStart + 8);
            const imgBytes = buf.subarray(dataBoxStart + 16, dataBoxStart + dataSize);
            const mime = typeFlag === 14 ? 'image/png' : 'image/jpeg';
            if (imgBytes.length > 32 && imgBytes.length <= 4 * 1024 * 1024) {
              return bytesToDataUrl(imgBytes, mime);
            }
          }
        }
      }
    }
  }
  return undefined;
}

function extractFlacCover(buf: Uint8Array): string | undefined {
  if (buf.length < 12 || buf[0] !== 0x66 || buf[1] !== 0x4c || buf[2] !== 0x61 || buf[3] !== 0x43) {
    return undefined;
  }
  let pos = 4;
  while (pos + 4 <= buf.length) {
    const header = buf[pos];
    const isLast = (header & 0x80) !== 0;
    const blockType = header & 0x7f;
    const blockLen = (buf[pos + 1] << 16) | (buf[pos + 2] << 8) | buf[pos + 3];
    const dataStart = pos + 4;
    const dataEnd = Math.min(buf.length, dataStart + blockLen);

    if (blockType === 6 && dataStart + 32 <= dataEnd) {
      let off = dataStart + 4; // skip picture type
      const mimeLen = readU32BE(buf, off);
      off += 4;
      if (off + mimeLen + 4 <= dataEnd) {
        const mime = new TextDecoder('ascii').decode(buf.subarray(off, off + mimeLen));
        off += mimeLen;
        const descLen = readU32BE(buf, off);
        off += 4 + descLen + 16; // skip width, height, depth, colors
        if (off + 4 <= dataEnd) {
          const picLen = readU32BE(buf, off);
          off += 4;
          if (off + picLen <= dataEnd && picLen > 32 && picLen <= 4 * 1024 * 1024) {
            const resolvedMime = mime.startsWith('image/') ? mime : 'image/jpeg';
            return bytesToDataUrl(buf.subarray(off, off + picLen), resolvedMime);
          }
        }
      }
    }

    pos = dataEnd;
    if (isLast) break;
  }
  return undefined;
}

export function measureAudioDuration(dataUrl: string): Promise<number> {
  return new Promise((resolve) => {
    const audio = new Audio();
    const cleanup = () => {
      audio.onloadedmetadata = null;
      audio.onerror = null;
      audio.src = '';
    };
    const timer = window.setTimeout(() => {
      cleanup();
      resolve(0);
    }, 3500);
    audio.onloadedmetadata = () => {
      window.clearTimeout(timer);
      const dur = Number.isFinite(audio.duration) ? Math.round(audio.duration * 10) / 10 : 0;
      cleanup();
      resolve(dur);
    };
    audio.onerror = () => {
      window.clearTimeout(timer);
      cleanup();
      resolve(0);
    };
    audio.src = dataUrl;
  });
}

export async function prepareTrackFromFile(
  file: File,
  opts?: { kind?: MusgaTrackKind; category?: string }
): Promise<MusgaTrack> {
  const nameLower = file.name.toLowerCase();
  const looksLikeAudio =
    file.type.startsWith('audio/') ||
    /\.(mp3|wav|ogg|m4a|aac|flac|opus|webm)$/i.test(nameLower);
  if (!looksLikeAudio) {
    throw new Error('Selecione um arquivo de áudio válido (.mp3, .ogg, .wav, .m4a, .webm).');
  }
  if (file.size > MUSGA_MAX_TRACK_BYTES) {
    throw new Error('O áudio excede o limite de 6 MB para sincronização P2P na Mesa.');
  }

  const buffer = await file.arrayBuffer();
  const headSlice = new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 2 * 1024 * 1024));
  const id3 = extractId3Tags(headSlice);
  const rawCover =
    id3.rawCoverDataUrl || extractMp4Cover(headSlice) || extractFlacCover(headSlice);
  const coverDataUrl = rawCover
    ? await compressMusgaCover(rawCover)
    : undefined;

  const mimeType =
    file.type && file.type.startsWith('audio/')
      ? file.type
      : nameLower.endsWith('.ogg') || nameLower.endsWith('.opus')
      ? 'audio/ogg'
      : nameLower.endsWith('.wav')
      ? 'audio/wav'
      : nameLower.endsWith('.m4a')
      ? 'audio/mp4'
      : nameLower.endsWith('.webm')
      ? 'audio/webm'
      : 'audio/mpeg';

  const audioDataUrl = bytesToDataUrl(new Uint8Array(buffer), mimeType);
  const duration = await measureAudioDuration(audioDataUrl);

  const fallbackTitle = file.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
  const kind: MusgaTrackKind =
    opts?.kind ?? (duration > 0 && duration <= 12 ? 'sfx' : 'music');
  const category = opts?.category || (kind === 'sfx' ? 'Efeito' : 'Ambiente');
  const now = Date.now();

  const cleanId3Title = id3.title && !/\uFFFD/.test(id3.title) ? id3.title : '';
  const cleanId3Artist = id3.artist && !/\uFFFD/.test(id3.artist) ? id3.artist : '';

  return {
    id: `musga_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    title: (cleanId3Title || fallbackTitle || 'Faixa sem título').slice(0, 120),
    artist: cleanId3Artist.slice(0, 80),
    category,
    kind,
    duration,
    size: file.size,
    mimeType,
    coverDataUrl,
    createdAt: now,
    updatedAt: now,
    audioDataUrl,
  };
}
