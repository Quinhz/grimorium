import JSZip from 'jszip';
import {
  APP_VERSION,
  CUSTOM_SPELLS_KEY,
  JOURNAL_STORAGE_KEY,
  MESA_CHANNEL_STORAGE_KEY,
  MESA_META_GENERAL_STORAGE_KEY,
  MESA_MSG_STORAGE_KEY,
  MSG_CHATS_STORAGE_KEY,
  MSG_HIDDEN_IDS_STORAGE_KEY,
  MSG_IDENTITY_STORAGE_KEY,
  MUSGA_PREFS_STORAGE_KEY,
  PLUGINS_STORAGE_KEY,
  SETTINGS_STORAGE_KEY,
  STORAGE_KEY,
  USER_STORAGE_KEY,
  WELCOME_SEEN_KEY,
  ZAI_STORAGE_KEY,
} from '../data/constants';
import { MSG_WALLPAPERS_KEY } from './msgAppearance';
import { extractMimeFromDataUrl, getExtensionForMime } from './externalShare';
import { readAllMediaMap } from './msgMediaDb';
import type { BookRecord, MusgaPlaylist, MusgaTrack } from '../types';

export type BackupCategoryId =
  | 'characters'
  | 'journal'
  | 'plugins'
  | 'profile'
  | 'msg'
  | 'musga'
  | 'books';

export type BackupFormat = 'json' | 'zip';

export interface BackupCategoryMeta {
  id: BackupCategoryId;
  label: string;
  description: string;
}

export const BACKUP_CATEGORIES: ReadonlyArray<BackupCategoryMeta> = [
  {
    id: 'characters',
    label: 'Fichas e magias',
    description: 'Personagens, retratos e magias personalizadas',
  },
  {
    id: 'journal',
    label: 'Diário de sessão',
    description: 'Resumos, NPCs, locais, notas Zai, loot e ganchos',
  },
  {
    id: 'plugins',
    label: 'Plugins e sistemas',
    description: 'Sistemas customizados e plugins instalados',
  },
  {
    id: 'profile',
    label: 'Perfil e preferências',
    description: 'Nome, foto local, tema e ajustes do app',
  },
  {
    id: 'msg',
    label: 'MSG e Mesa',
    description: 'Conversas, GIFs, áudios e papéis de parede',
  },
  {
    id: 'musga',
    label: 'Musga e playlists',
    description: 'Faixas, capas e playlists salvas',
  },
  {
    id: 'books',
    label: 'Livros PDF',
    description: 'Biblioteca local de livros de referência',
  },
];

export const ALL_BACKUP_CATEGORY_IDS: BackupCategoryId[] = BACKUP_CATEGORIES.map((c) => c.id);

const CATEGORY_LOCAL_KEYS: Record<BackupCategoryId, readonly string[]> = {
  characters: [STORAGE_KEY, CUSTOM_SPELLS_KEY],
  journal: [JOURNAL_STORAGE_KEY, ZAI_STORAGE_KEY],
  plugins: [PLUGINS_STORAGE_KEY],
  profile: [
    USER_STORAGE_KEY,
    SETTINGS_STORAGE_KEY,
    WELCOME_SEEN_KEY,
    MUSGA_PREFS_STORAGE_KEY,
  ],
  msg: [
    MSG_CHATS_STORAGE_KEY,
    MSG_IDENTITY_STORAGE_KEY,
    MESA_MSG_STORAGE_KEY,
    MESA_CHANNEL_STORAGE_KEY,
    MESA_META_GENERAL_STORAGE_KEY,
    MSG_HIDDEN_IDS_STORAGE_KEY,
    MSG_WALLPAPERS_KEY,
  ],
  musga: [],
  books: [],
};

const ASSET_TOKEN_PREFIX = '__YUKI_ASSET__:';

const BOOKS_DB = { name: 'grimorio_books', store: 'books' } as const;
const MSG_MEDIA_DB = { name: 'yuki_msg_media_v1', store: 'media' } as const;
const WALLPAPER_DB = { name: 'yuki_msg_wallpapers_db', store: 'images' } as const;
const MUSGA_DB = { name: 'yuki_musga_v1', store: 'tracks' } as const;
const MUSGA_PLAYLISTS_DB = { name: 'yuki_musga_playlists_v1', store: 'playlists' } as const;

const ALREADY_COMPRESSED_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'audio/mpeg',
  'audio/mp3',
  'audio/ogg',
  'audio/opus',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/aac',
  'audio/webm',
  'audio/flac',
  'application/pdf',
  'video/mp4',
  'video/webm',
]);

interface StoredMsgMediaRow {
  id: string;
  dataUrl: string;
  size: number;
  mimeType: string;
  updatedAt: number;
}

interface StoredWallpaperRow {
  id: string;
  dataUrl: string;
  updatedAt: number;
}

interface BackupCounts {
  characters?: number;
  spells?: number;
  plugins?: number;
  profile?: number;
  msgLocal?: number;
  msgMedia?: number;
  wallpapers?: number;
  musgaTracks?: number;
  musgaPlaylists?: number;
  books?: number;
}

interface ZipManifest {
  app: 'yuki';
  formatVersion: 1;
  appVersion: string;
  createdAt: string;
  mode: 'full' | 'custom';
  categories: BackupCategoryId[];
  counts: BackupCounts;
  mediaFiles: number;
  assetMimes: Record<string, string>;
}

interface JsonBackupPayload {
  app: 'yuki';
  formatVersion: 1;
  appVersion: string;
  createdAt: string;
  mode: 'full' | 'custom';
  categories: BackupCategoryId[];
  counts: BackupCounts;
  localStorage: Record<string, string>;
}

export interface BackupCategoryStats {
  id: BackupCategoryId;
  itemCount: number;
  bytes: number;
  hasMedia: boolean;
  empty: boolean;
}

export interface BackupEstimate {
  byCategory: Record<BackupCategoryId, BackupCategoryStats>;
  totalBytes: number;
  recommendedFormat: BackupFormat;
  hasAnyData: boolean;
}

export interface BackupPreview {
  fileName: string;
  fileSize: number;
  format: BackupFormat;
  createdAt: string;
  appVersion: string;
  mode: 'full' | 'custom';
  categories: BackupCategoryId[];
  counts: BackupCounts;
  mediaFiles: number;
  warnings: string[];
}

export interface BackupExportResult {
  blob: Blob;
  fileName: string;
  format: BackupFormat;
  bytes: number;
  mediaFiles: number;
}

/* ---------- Binary / Encoding helpers ---------- */

function byteSizeOf(str: string): number {
  try {
    return new Blob([str]).size;
  } catch {
    return str.length * 2;
  }
}

function isMediaDataUrl(val: unknown): val is string {
  return (
    typeof val === 'string' &&
    val.includes(';base64,') &&
    (val.startsWith('data:image/') ||
      val.startsWith('data:audio/') ||
      val.startsWith('data:video/') ||
      val.startsWith('data:application/pdf'))
  );
}

function dataUrlToUint8(dataUrl: string): { bytes: Uint8Array; mime: string } {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    throw new Error('Mídia inválida encontrada nos dados.');
  }
  const mime = extractMimeFromDataUrl(dataUrl);
  const body = dataUrl.slice(commaIdx + 1);
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return { bytes, mime };
}

function uint8ToDataUrl(bytes: Uint8Array, mime: string): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:${mime};base64,${btoa(binary)}`;
}

function compressionForMime(mime: string): { compression: 'STORE' | 'DEFLATE'; compressionOptions?: { level: number } } {
  const clean = mime.split(';')[0].trim().toLowerCase();
  if (ALREADY_COMPRESSED_MIMES.has(clean)) {
    return { compression: 'STORE' };
  }
  return { compression: 'DEFLATE', compressionOptions: { level: 6 } };
}

function safeId(raw: string, fallback: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return cleaned || fallback;
}

function mimeFromExtension(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase() || '';
  if (ext === 'png') return 'image/png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'svg') return 'image/svg+xml';
  if (ext === 'mp3') return 'audio/mpeg';
  if (ext === 'ogg' || ext === 'opus') return 'audio/ogg';
  if (ext === 'wav') return 'audio/wav';
  if (ext === 'm4a') return 'audio/mp4';
  if (ext === 'webm') return 'audio/webm';
  if (ext === 'aac') return 'audio/aac';
  if (ext === 'flac') return 'audio/flac';
  if (ext === 'pdf') return 'application/pdf';
  return 'application/octet-stream';
}

function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl.length;
  return Math.max(0, Math.round(((dataUrl.length - commaIdx - 1) * 3) / 4));
}

function formatDateForFilename(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/* ---------- Generic IndexedDB helpers ---------- */

function openDb(name: string, storeName: string): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      const req = indexedDB.open(name, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(storeName)) {
          req.result.createObjectStore(storeName, { keyPath: 'id' });
        }
      };
      req.onerror = () => resolve(null);
      req.onsuccess = () => resolve(req.result);
    } catch {
      resolve(null);
    }
  });
}

async function idbGetAll<T>(name: string, storeName: string): Promise<T[]> {
  const db = await openDb(name, storeName);
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).getAll();
      req.onerror = () => {
        db.close();
        resolve([]);
      };
      req.onsuccess = () => {
        const rows = (req.result as T[]) || [];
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

async function idbReplaceAll<T>(name: string, storeName: string, rows: T[]): Promise<void> {
  const db = await openDb(name, storeName);
  if (!db) return;
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      store.clear();
      for (const row of rows) {
        store.put(row);
      }
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        const err = tx.error;
        db.close();
        reject(err || new Error('Falha ao gravar dados locais.'));
      };
    } catch (err) {
      try {
        db.close();
      } catch {
        // ignore
      }
      reject(err);
    }
  });
}

/* ---------- Inline asset extraction & rehydration ---------- */

interface AssetCollector {
  zip: JSZip;
  assetMimes: Record<string, string>;
  dedupe: Map<string, string>;
  counter: number;
  mediaFiles: number;
}

function createAssetCollector(zip: JSZip): AssetCollector {
  return {
    zip,
    assetMimes: {},
    dedupe: new Map<string, string>(),
    counter: 0,
    mediaFiles: 0,
  };
}

function registerDataUrlAsset(
  collector: AssetCollector,
  dataUrl: string,
  folder: string,
  preferredId?: string
): string {
  const existing = collector.dedupe.get(dataUrl);
  if (existing) {
    return `${ASSET_TOKEN_PREFIX}${existing}`;
  }
  const { bytes, mime } = dataUrlToUint8(dataUrl);
  const ext = getExtensionForMime(mime, 'bin');
  const idPart = preferredId
    ? safeId(preferredId, `item_${++collector.counter}`)
    : `item_${++collector.counter}`;
  let path = `assets/${folder}/${idPart}.${ext}`;
  while (collector.assetMimes[path]) {
    path = `assets/${folder}/${idPart}_${++collector.counter}.${ext}`;
  }
  collector.zip.file(path, bytes, compressionForMime(mime));
  collector.assetMimes[path] = mime;
  collector.dedupe.set(dataUrl, path);
  collector.mediaFiles += 1;
  return `${ASSET_TOKEN_PREFIX}${path}`;
}

function extractInlineMediaDeep(
  value: unknown,
  collector: AssetCollector,
  folder: string
): unknown {
  if (typeof value === 'string') {
    if (isMediaDataUrl(value)) {
      return registerDataUrlAsset(collector, value, folder);
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => extractInlineMediaDeep(item, collector, folder));
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = extractInlineMediaDeep(v, collector, folder);
    }
    return out;
  }
  return value;
}

async function readZipAssetAsDataUrl(
  zip: JSZip,
  path: string,
  assetMimes: Record<string, string>,
  cache: Map<string, string>
): Promise<string | undefined> {
  const cached = cache.get(path);
  if (cached) return cached;
  const entry = zip.file(path);
  if (!entry) return undefined;
  const bytes = await entry.async('uint8array');
  const mime = assetMimes[path] || mimeFromExtension(path);
  const dataUrl = uint8ToDataUrl(bytes, mime);
  cache.set(path, dataUrl);
  return dataUrl;
}

async function rehydrateInlineMediaDeep(
  value: unknown,
  zip: JSZip,
  assetMimes: Record<string, string>,
  cache: Map<string, string>
): Promise<unknown> {
  if (typeof value === 'string') {
    if (value.startsWith(ASSET_TOKEN_PREFIX)) {
      const path = value.slice(ASSET_TOKEN_PREFIX.length);
      const dataUrl = await readZipAssetAsDataUrl(zip, path, assetMimes, cache);
      return dataUrl ?? '';
    }
    return value;
  }
  if (Array.isArray(value)) {
    const out: unknown[] = [];
    for (const item of value) {
      out.push(await rehydrateInlineMediaDeep(item, zip, assetMimes, cache));
    }
    return out;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = await rehydrateInlineMediaDeep(v, zip, assetMimes, cache);
    }
    return out;
  }
  return value;
}

function hasInlineMediaDataUrl(raw: string): boolean {
  return (
    raw.includes('data:image/') ||
    raw.includes('data:audio/') ||
    raw.includes('data:video/') ||
    raw.includes('data:application/pdf')
  );
}

function countLocalStorageItems(key: string, raw: string): number {
  try {
    const parsed = JSON.parse(raw);
    if (key === STORAGE_KEY) {
      return Array.isArray(parsed?.characters) ? parsed.characters.length : 0;
    }
    if (
      key === MSG_CHATS_STORAGE_KEY ||
      key === MESA_CHANNEL_STORAGE_KEY ||
      key === MESA_META_GENERAL_STORAGE_KEY
    ) {
      return Array.isArray(parsed) ? parsed.length : 0;
    }
    if (key === MESA_MSG_STORAGE_KEY) {
      const threads = Array.isArray(parsed?.threads) ? parsed.threads.length : 0;
      const groups = Array.isArray(parsed?.groups) ? parsed.groups.length : 0;
      return threads + groups;
    }
    if (key === CUSTOM_SPELLS_KEY || key === PLUGINS_STORAGE_KEY || key === JOURNAL_STORAGE_KEY) {
      return Array.isArray(parsed) ? parsed.length : 0;
    }
    if (key === ZAI_STORAGE_KEY) {
      return Array.isArray(parsed?.notes) ? parsed.notes.length : 0;
    }
    if (key === MSG_WALLPAPERS_KEY && parsed && typeof parsed === 'object') {
      return Object.keys(parsed).length;
    }
    return raw.trim() ? 1 : 0;
  } catch {
    return raw.trim() ? 1 : 0;
  }
}

function safeReadLocal(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function isValidCategoryId(val: unknown): val is BackupCategoryId {
  return typeof val === 'string' && (ALL_BACKUP_CATEGORY_IDS as string[]).includes(val);
}

/* ---------- Public API: Inspect current data ---------- */

export async function inspectCurrentBackupStats(
  selectedCategories?: BackupCategoryId[]
): Promise<BackupEstimate> {
  const [books, msgMediaMap, wallpapers, tracks, playlists] = await Promise.all([
    idbGetAll<BookRecord>(BOOKS_DB.name, BOOKS_DB.store),
    readAllMediaMap(),
    idbGetAll<StoredWallpaperRow>(WALLPAPER_DB.name, WALLPAPER_DB.store),
    idbGetAll<MusgaTrack>(MUSGA_DB.name, MUSGA_DB.store),
    idbGetAll<MusgaPlaylist>(MUSGA_PLAYLISTS_DB.name, MUSGA_PLAYLISTS_DB.store),
  ]);

  const byCategory = {} as Record<BackupCategoryId, BackupCategoryStats>;

  for (const cat of ALL_BACKUP_CATEGORY_IDS) {
    let bytes = 0;
    let itemCount = 0;
    let hasMedia = false;

    for (const key of CATEGORY_LOCAL_KEYS[cat]) {
      const val = safeReadLocal(key);
      if (val === null) continue;
      bytes += byteSizeOf(val);
      itemCount += countLocalStorageItems(key, val);
      if (hasInlineMediaDataUrl(val)) {
        hasMedia = true;
      }
    }

    if (cat === 'msg') {
      if (msgMediaMap.size > 0) {
        hasMedia = true;
        itemCount += msgMediaMap.size;
        msgMediaMap.forEach((dataUrl) => {
          bytes += estimateDataUrlBytes(dataUrl);
        });
      }
      if (wallpapers.length > 0) {
        hasMedia = true;
        itemCount += wallpapers.length;
        for (const wp of wallpapers) {
          if (typeof wp?.dataUrl === 'string') {
            bytes += estimateDataUrlBytes(wp.dataUrl);
          }
        }
      }
    } else if (cat === 'musga') {
      if (tracks.length > 0) {
        hasMedia = true;
        itemCount += tracks.length;
        for (const t of tracks) {
          bytes +=
            typeof t.size === 'number' && t.size > 0
              ? t.size
              : estimateDataUrlBytes(t.audioDataUrl || '');
          if (t.coverDataUrl) {
            bytes += estimateDataUrlBytes(t.coverDataUrl);
          }
        }
      }
      if (playlists.length > 0) {
        itemCount += playlists.length;
        for (const p of playlists) {
          if (p.coverDataUrl) {
            hasMedia = true;
            bytes += estimateDataUrlBytes(p.coverDataUrl);
          }
          bytes += byteSizeOf(JSON.stringify({ id: p.id, name: p.name, description: p.description, trackIds: p.trackIds }));
        }
      }
    } else if (cat === 'books') {
      if (books.length > 0) {
        hasMedia = true;
        itemCount += books.length;
        for (const b of books) {
          if (b?.blob && typeof b.blob.size === 'number') {
            bytes += b.blob.size;
          }
        }
      }
    }

    byCategory[cat] = {
      id: cat,
      itemCount,
      bytes,
      hasMedia,
      empty: bytes === 0 && itemCount === 0,
    };
  }

  const active = selectedCategories?.length
    ? selectedCategories.filter((c) => isValidCategoryId(c))
    : ALL_BACKUP_CATEGORY_IDS;

  let totalBytes = 0;
  let anyMedia = false;
  let hasAnyData = false;
  for (const cat of active) {
    const stat = byCategory[cat];
    totalBytes += stat.bytes;
    if (stat.hasMedia) anyMedia = true;
    if (!stat.empty) hasAnyData = true;
  }

  return {
    byCategory,
    totalBytes,
    recommendedFormat: anyMedia ? 'zip' : 'json',
    hasAnyData,
  };
}

/* ---------- Public API: Export ---------- */

export async function exportBackup(
  selectedCategories: BackupCategoryId[],
  onProgress?: (label: string) => void
): Promise<BackupExportResult> {
  const uniqueCats = Array.from(new Set(selectedCategories.filter(isValidCategoryId)));
  if (uniqueCats.length === 0) {
    throw new Error('Selecione ao menos uma categoria para exportar.');
  }

  const isFull = uniqueCats.length === ALL_BACKUP_CATEGORY_IDS.length;
  const mode: 'full' | 'custom' = isFull ? 'full' : 'custom';
  const now = new Date();
  const dateStamp = formatDateForFilename(now);

  onProgress?.('Coletando dados locais...');

  // Collect localStorage entries
  const localMap: Record<string, string> = {};
  let hasInlineMedia = false;
  for (const cat of uniqueCats) {
    for (const key of CATEGORY_LOCAL_KEYS[cat]) {
      const val = safeReadLocal(key);
      if (val !== null) {
        localMap[key] = val;
        if (hasInlineMediaDataUrl(val)) hasInlineMedia = true;
      }
    }
  }

  // Collect IndexedDB data for selected categories
  const books = uniqueCats.includes('books')
    ? await idbGetAll<BookRecord>(BOOKS_DB.name, BOOKS_DB.store)
    : [];
  const msgMediaRows = uniqueCats.includes('msg')
    ? await idbGetAll<StoredMsgMediaRow>(MSG_MEDIA_DB.name, MSG_MEDIA_DB.store)
    : [];
  const msgMediaMap = uniqueCats.includes('msg') ? await readAllMediaMap() : new Map<string, string>();
  const wallpapers = uniqueCats.includes('msg')
    ? await idbGetAll<StoredWallpaperRow>(WALLPAPER_DB.name, WALLPAPER_DB.store)
    : [];
  const musgaTracks = uniqueCats.includes('musga')
    ? await idbGetAll<MusgaTrack>(MUSGA_DB.name, MUSGA_DB.store)
    : [];
  const musgaPlaylists = uniqueCats.includes('musga')
    ? await idbGetAll<MusgaPlaylist>(MUSGA_PLAYLISTS_DB.name, MUSGA_PLAYLISTS_DB.store)
    : [];

  // Merge memCache entries into msgMediaRows in case a GIF/audio was just added
  if (uniqueCats.includes('msg') && msgMediaMap.size > 0) {
    const existingIds = new Set(msgMediaRows.map((r) => r.id));
    msgMediaMap.forEach((dataUrl, ref) => {
      const id = ref.startsWith('idb-media:') ? ref.slice('idb-media:'.length) : ref;
      if (!existingIds.has(id) && dataUrl.startsWith('data:')) {
        msgMediaRows.push({
          id,
          dataUrl,
          size: estimateDataUrlBytes(dataUrl),
          mimeType: extractMimeFromDataUrl(dataUrl),
          updatedAt: Date.now(),
        });
      }
    });
  }

  const playlistHasCover = musgaPlaylists.some((p) => typeof p.coverDataUrl === 'string' && p.coverDataUrl.startsWith('data:'));
  const needsZip =
    hasInlineMedia ||
    books.length > 0 ||
    msgMediaRows.length > 0 ||
    wallpapers.length > 0 ||
    musgaTracks.length > 0 ||
    playlistHasCover;

  const counts: BackupCounts = {};
  if (uniqueCats.includes('characters')) {
    const rawChars = localMap[STORAGE_KEY];
    const rawSpells = localMap[CUSTOM_SPELLS_KEY];
    counts.characters = rawChars ? countLocalStorageItems(STORAGE_KEY, rawChars) : 0;
    counts.spells = rawSpells ? countLocalStorageItems(CUSTOM_SPELLS_KEY, rawSpells) : 0;
  }
  if (uniqueCats.includes('plugins')) {
    const raw = localMap[PLUGINS_STORAGE_KEY];
    counts.plugins = raw ? countLocalStorageItems(PLUGINS_STORAGE_KEY, raw) : 0;
  }
  if (uniqueCats.includes('profile')) {
    counts.profile = Object.keys(localMap).filter((k) =>
      CATEGORY_LOCAL_KEYS.profile.includes(k)
    ).length;
  }
  if (uniqueCats.includes('msg')) {
    let msgLocal = 0;
    for (const k of CATEGORY_LOCAL_KEYS.msg) {
      if (localMap[k]) msgLocal += countLocalStorageItems(k, localMap[k]);
    }
    counts.msgLocal = msgLocal;
    counts.msgMedia = msgMediaRows.length;
    counts.wallpapers = wallpapers.length;
  }
  if (uniqueCats.includes('musga')) {
    counts.musgaTracks = musgaTracks.length;
    counts.musgaPlaylists = musgaPlaylists.length;
  }
  if (uniqueCats.includes('books')) {
    counts.books = books.length;
  }

  // Lightweight JSON export when there are no binary/media assets
  if (!needsZip) {
    onProgress?.('Gerando arquivo JSON...');
    const payload: JsonBackupPayload = {
      app: 'yuki',
      formatVersion: 1,
      appVersion: APP_VERSION,
      createdAt: now.toISOString(),
      mode,
      categories: uniqueCats,
      counts,
      localStorage: localMap,
    };
    const jsonText = JSON.stringify(payload);
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    const fileName = `yuki-backup-${isFull ? 'completo' : 'personalizado'}-${dateStamp}.json`;
    return { blob, fileName, format: 'json', bytes: blob.size, mediaFiles: 0 };
  }

  // Optimized ZIP export: real binary assets + deflated JSON data
  onProgress?.('Otimizando mídias e arquivos...');
  const zip = new JSZip();
  const collector = createAssetCollector(zip);

  // Extract inline base64 images/audio from localStorage JSON into real binary assets
  const processedLocal: Record<string, string> = {};
  for (const [key, raw] of Object.entries(localMap)) {
    if (!hasInlineMediaDataUrl(raw)) {
      processedLocal[key] = raw;
      continue;
    }
    try {
      const parsed = JSON.parse(raw);
      const extracted = extractInlineMediaDeep(parsed, collector, 'inline');
      processedLocal[key] = JSON.stringify(extracted);
    } catch {
      processedLocal[key] = raw;
    }
  }
  zip.file('data/localStorage.json', JSON.stringify(processedLocal), {
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  if (uniqueCats.includes('msg')) {
    const mediaIndex = msgMediaRows.map((row) => {
      let assetToken = '';
      if (isMediaDataUrl(row.dataUrl)) {
        assetToken = registerDataUrlAsset(collector, row.dataUrl, 'msg-media', row.id);
      }
      return {
        id: row.id,
        size: row.size,
        mimeType: row.mimeType,
        updatedAt: row.updatedAt,
        asset: assetToken,
      };
    });
    zip.file('data/msg-media.json', JSON.stringify(mediaIndex), {
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });

    const wpIndex = wallpapers.map((row) => {
      let assetToken = '';
      if (isMediaDataUrl(row.dataUrl)) {
        assetToken = registerDataUrlAsset(collector, row.dataUrl, 'wallpapers', row.id);
      }
      return {
        id: row.id,
        updatedAt: row.updatedAt,
        asset: assetToken,
      };
    });
    zip.file('data/wallpapers.json', JSON.stringify(wpIndex), {
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });
  }

  if (uniqueCats.includes('musga')) {
    const trackIndex = musgaTracks.map((t) => {
      const audioAsset = isMediaDataUrl(t.audioDataUrl)
        ? registerDataUrlAsset(collector, t.audioDataUrl, 'musga', t.id)
        : '';
      const coverAsset = t.coverDataUrl && isMediaDataUrl(t.coverDataUrl)
        ? registerDataUrlAsset(collector, t.coverDataUrl, 'musga-covers', t.id)
        : undefined;
      return {
        ...t,
        audioDataUrl: audioAsset || t.audioDataUrl,
        coverDataUrl: coverAsset ?? t.coverDataUrl,
      };
    });
    zip.file('data/musga-tracks.json', JSON.stringify(trackIndex), {
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });

    const playlistIndex = musgaPlaylists.map((p) => {
      const coverAsset = p.coverDataUrl && isMediaDataUrl(p.coverDataUrl)
        ? registerDataUrlAsset(collector, p.coverDataUrl, 'playlist-covers', p.id)
        : undefined;
      return {
        ...p,
        coverDataUrl: coverAsset ?? p.coverDataUrl,
      };
    });
    zip.file('data/musga-playlists.json', JSON.stringify(playlistIndex), {
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });
  }

  if (uniqueCats.includes('books')) {
    const bookIndex: Array<{ id: string; name: string; addedAt: number; asset: string; mimeType: string }> = [];
    for (const book of books) {
      let assetPath = '';
      const mimeType = book.blob?.type || 'application/pdf';
      if (book.blob && typeof book.blob.arrayBuffer === 'function') {
        const bytes = new Uint8Array(await book.blob.arrayBuffer());
        const ext = getExtensionForMime(mimeType, 'pdf');
        assetPath = `assets/books/${safeId(book.id, `book_${++collector.counter}`)}.${ext}`;
        zip.file(assetPath, bytes, compressionForMime(mimeType));
        collector.assetMimes[assetPath] = mimeType;
        collector.mediaFiles += 1;
      }
      bookIndex.push({
        id: book.id,
        name: book.name,
        addedAt: book.addedAt || Date.now(),
        asset: assetPath,
        mimeType,
      });
    }
    zip.file('data/books.json', JSON.stringify(bookIndex), {
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });
  }

  const manifest: ZipManifest = {
    app: 'yuki',
    formatVersion: 1,
    appVersion: APP_VERSION,
    createdAt: now.toISOString(),
    mode,
    categories: uniqueCats,
    counts,
    mediaFiles: collector.mediaFiles,
    assetMimes: collector.assetMimes,
  };
  zip.file('manifest.json', JSON.stringify(manifest), {
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  onProgress?.('Compactando arquivo ZIP...');
  const blob = await zip.generateAsync({ type: 'blob' }, (meta) => {
    if (onProgress && meta.percent > 0) {
      onProgress(`Compactando... ${Math.round(meta.percent)}%`);
    }
  });
  const fileName = `yuki-backup-${isFull ? 'completo' : 'personalizado'}-${dateStamp}.zip`;
  return { blob, fileName, format: 'zip', bytes: blob.size, mediaFiles: collector.mediaFiles };
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 2500);
}

/* ---------- Public API: Inspect & Restore ---------- */

async function detectBackupFormat(file: File): Promise<BackupFormat> {
  try {
    const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    if (head.length >= 2 && head[0] === 0x50 && head[1] === 0x4b) {
      return 'zip';
    }
  } catch {
    // fallback to extension
  }
  if (file.name.toLowerCase().endsWith('.zip') || file.type.includes('zip')) {
    return 'zip';
  }
  return 'json';
}

export async function inspectBackupFile(file: File): Promise<BackupPreview> {
  const format = await detectBackupFormat(file);
  const warnings: string[] = [];

  if (format === 'zip') {
    let zip: JSZip;
    try {
      zip = await JSZip.loadAsync(file);
    } catch {
      throw new Error('Não foi possível abrir o arquivo ZIP. Verifique se ele não está corrompido.');
    }
    const manifestEntry = zip.file('manifest.json');
    if (!manifestEntry) {
      throw new Error('Este arquivo ZIP não é um backup válido do Yuki.');
    }
    let manifest: ZipManifest;
    try {
      manifest = JSON.parse(await manifestEntry.async('text')) as ZipManifest;
    } catch {
      throw new Error('Os metadados deste backup estão inválidos.');
    }
    if (manifest?.app !== 'yuki' || manifest?.formatVersion !== 1) {
      throw new Error('Formato de backup incompatível com esta versão do Yuki.');
    }
    const categories = Array.isArray(manifest.categories)
      ? manifest.categories.filter(isValidCategoryId)
      : [];
    if (categories.length === 0) {
      throw new Error('Nenhuma categoria válida foi encontrada neste backup.');
    }
    return {
      fileName: file.name,
      fileSize: file.size,
      format: 'zip',
      createdAt: manifest.createdAt || '',
      appVersion: manifest.appVersion || '',
      mode: manifest.mode === 'custom' ? 'custom' : 'full',
      categories,
      counts: manifest.counts || {},
      mediaFiles: Number(manifest.mediaFiles) || 0,
      warnings,
    };
  }

  let parsed: JsonBackupPayload;
  try {
    parsed = JSON.parse(await file.text()) as JsonBackupPayload;
  } catch {
    throw new Error('Não foi possível ler o arquivo JSON. Verifique se ele é um backup válido.');
  }
  if (parsed?.app !== 'yuki' || parsed?.formatVersion !== 1 || !parsed.localStorage || typeof parsed.localStorage !== 'object') {
    throw new Error('Este arquivo JSON não é um backup válido do Yuki.');
  }
  const categories = Array.isArray(parsed.categories)
    ? parsed.categories.filter(isValidCategoryId)
    : [];
  if (categories.length === 0) {
    throw new Error('Nenhuma categoria válida foi encontrada neste backup.');
  }
  return {
    fileName: file.name,
    fileSize: file.size,
    format: 'json',
    createdAt: parsed.createdAt || '',
    appVersion: parsed.appVersion || '',
    mode: parsed.mode === 'custom' ? 'custom' : 'full',
    categories,
    counts: parsed.counts || {},
    mediaFiles: 0,
    warnings,
  };
}

export async function restoreBackup(
  file: File,
  selectedCategories: BackupCategoryId[],
  onProgress?: (label: string) => void
): Promise<{ restoredCategories: BackupCategoryId[]; warnings: string[] }> {
  const uniqueCats = Array.from(new Set(selectedCategories.filter(isValidCategoryId)));
  if (uniqueCats.length === 0) {
    throw new Error('Selecione ao menos uma categoria para restaurar.');
  }

  const format = await detectBackupFormat(file);
  const warnings: string[] = [];

  if (format === 'json') {
    onProgress?.('Restaurando dados...');
    const parsed = JSON.parse(await file.text()) as JsonBackupPayload;
    if (parsed?.app !== 'yuki' || parsed?.formatVersion !== 1 || !parsed.localStorage) {
      throw new Error('Backup JSON inválido.');
    }

    for (const cat of uniqueCats) {
      const allowedKeys = CATEGORY_LOCAL_KEYS[cat];
      for (const key of allowedKeys) {
        if (Object.prototype.hasOwnProperty.call(parsed.localStorage, key) && typeof parsed.localStorage[key] === 'string') {
          try {
            localStorage.setItem(key, parsed.localStorage[key]);
          } catch {
            warnings.push(`Espaço insuficiente para restaurar "${key}".`);
          }
        } else {
          try {
            localStorage.removeItem(key);
          } catch {
            // ignore
          }
        }
      }
    }
    return { restoredCategories: uniqueCats, warnings };
  }

  onProgress?.('Abrindo pacote ZIP...');
  const zip = await JSZip.loadAsync(file);
  const manifestEntry = zip.file('manifest.json');
  if (!manifestEntry) {
    throw new Error('Este arquivo ZIP não é um backup válido do Yuki.');
  }
  const manifest = JSON.parse(await manifestEntry.async('text')) as ZipManifest;
  if (manifest?.app !== 'yuki' || manifest?.formatVersion !== 1) {
    throw new Error('Formato de backup incompatível.');
  }
  const assetMimes = manifest.assetMimes || {};
  const assetCache = new Map<string, string>();

  // 1) localStorage keys for selected categories
  const localEntry = zip.file('data/localStorage.json');
  if (localEntry) {
    onProgress?.('Restaurando dados e preferências...');
    const rawLocal = JSON.parse(await localEntry.async('text')) as Record<string, string>;
    for (const cat of uniqueCats) {
      for (const key of CATEGORY_LOCAL_KEYS[cat]) {
        const val = rawLocal[key];
        if (typeof val !== 'string') {
          try {
            localStorage.removeItem(key);
          } catch {
            // ignore
          }
          continue;
        }
        let finalVal = val;
        if (val.includes(ASSET_TOKEN_PREFIX)) {
          try {
            const parsedVal = JSON.parse(val);
            const hydrated = await rehydrateInlineMediaDeep(parsedVal, zip, assetMimes, assetCache);
            finalVal = JSON.stringify(hydrated);
          } catch {
            warnings.push(`Alguma imagem em "${key}" não pôde ser restaurada.`);
          }
        }
        try {
          localStorage.setItem(key, finalVal);
        } catch {
          warnings.push(`Espaço insuficiente no navegador para "${key}".`);
        }
      }
    }
  }

  // 2) MSG media & wallpapers IndexedDB
  if (uniqueCats.includes('msg')) {
    const mediaEntry = zip.file('data/msg-media.json');
    if (mediaEntry) {
      onProgress?.('Restaurando mídias do MSG...');
      const rows = JSON.parse(await mediaEntry.async('text')) as Array<{
        id: string;
        size: number;
        mimeType: string;
        updatedAt: number;
        asset?: string;
      }>;
      const restored: StoredMsgMediaRow[] = [];
      for (const row of rows) {
        if (!row?.id || !row.asset) continue;
        const path = row.asset.startsWith(ASSET_TOKEN_PREFIX)
          ? row.asset.slice(ASSET_TOKEN_PREFIX.length)
          : row.asset;
        const dataUrl = await readZipAssetAsDataUrl(zip, path, assetMimes, assetCache);
        if (!dataUrl) continue;
        restored.push({
          id: row.id,
          dataUrl,
          size: Number(row.size) || estimateDataUrlBytes(dataUrl),
          mimeType: row.mimeType || extractMimeFromDataUrl(dataUrl),
          updatedAt: Number(row.updatedAt) || Date.now(),
        });
      }
      await idbReplaceAll(MSG_MEDIA_DB.name, MSG_MEDIA_DB.store, restored);
    }

    const wpEntry = zip.file('data/wallpapers.json');
    if (wpEntry) {
      onProgress?.('Restaurando papéis de parede...');
      const rows = JSON.parse(await wpEntry.async('text')) as Array<{
        id: string;
        updatedAt: number;
        asset?: string;
      }>;
      const restored: StoredWallpaperRow[] = [];
      for (const row of rows) {
        if (!row?.id || !row.asset) continue;
        const path = row.asset.startsWith(ASSET_TOKEN_PREFIX)
          ? row.asset.slice(ASSET_TOKEN_PREFIX.length)
          : row.asset;
        const dataUrl = await readZipAssetAsDataUrl(zip, path, assetMimes, assetCache);
        if (!dataUrl) continue;
        restored.push({
          id: row.id,
          dataUrl,
          updatedAt: Number(row.updatedAt) || Date.now(),
        });
      }
      await idbReplaceAll(WALLPAPER_DB.name, WALLPAPER_DB.store, restored);
    }
  }

  // 3) Musga tracks & playlists IndexedDB
  if (uniqueCats.includes('musga')) {
    const tracksEntry = zip.file('data/musga-tracks.json');
    if (tracksEntry) {
      onProgress?.('Restaurando faixas do Musga...');
      const rows = JSON.parse(await tracksEntry.async('text')) as MusgaTrack[];
      const restored: MusgaTrack[] = [];
      for (const t of rows) {
        if (!t?.id) continue;
        let audioDataUrl = t.audioDataUrl;
        if (typeof audioDataUrl === 'string' && audioDataUrl.startsWith(ASSET_TOKEN_PREFIX)) {
          const resolved = await readZipAssetAsDataUrl(
            zip,
            audioDataUrl.slice(ASSET_TOKEN_PREFIX.length),
            assetMimes,
            assetCache
          );
          if (!resolved) continue;
          audioDataUrl = resolved;
        }
        let coverDataUrl = t.coverDataUrl;
        if (typeof coverDataUrl === 'string' && coverDataUrl.startsWith(ASSET_TOKEN_PREFIX)) {
          coverDataUrl = await readZipAssetAsDataUrl(
            zip,
            coverDataUrl.slice(ASSET_TOKEN_PREFIX.length),
            assetMimes,
            assetCache
          );
        }
        restored.push({ ...t, audioDataUrl, coverDataUrl });
      }
      await idbReplaceAll(MUSGA_DB.name, MUSGA_DB.store, restored);
    }

    const playlistsEntry = zip.file('data/musga-playlists.json');
    if (playlistsEntry) {
      onProgress?.('Restaurando playlists...');
      const rows = JSON.parse(await playlistsEntry.async('text')) as MusgaPlaylist[];
      const restored: MusgaPlaylist[] = [];
      for (const p of rows) {
        if (!p?.id || typeof p.name !== 'string') continue;
        let coverDataUrl = p.coverDataUrl;
        if (typeof coverDataUrl === 'string' && coverDataUrl.startsWith(ASSET_TOKEN_PREFIX)) {
          coverDataUrl = await readZipAssetAsDataUrl(
            zip,
            coverDataUrl.slice(ASSET_TOKEN_PREFIX.length),
            assetMimes,
            assetCache
          );
        }
        restored.push({
          ...p,
          description: typeof p.description === 'string' ? p.description : '',
          trackIds: Array.isArray(p.trackIds)
            ? p.trackIds.filter((id): id is string => typeof id === 'string')
            : [],
          coverDataUrl,
        });
      }
      await idbReplaceAll(MUSGA_PLAYLISTS_DB.name, MUSGA_PLAYLISTS_DB.store, restored);
    }
  }

  // 4) PDF Books IndexedDB
  if (uniqueCats.includes('books')) {
    const booksEntry = zip.file('data/books.json');
    if (booksEntry) {
      onProgress?.('Restaurando livros PDF...');
      const rows = JSON.parse(await booksEntry.async('text')) as Array<{
        id: string;
        name: string;
        addedAt: number;
        asset: string;
        mimeType: string;
      }>;
      const restored: BookRecord[] = [];
      for (const row of rows) {
        if (!row?.id || !row.asset) continue;
        const entry = zip.file(row.asset);
        if (!entry) continue;
        const bytes = await entry.async('uint8array');
        const mime = row.mimeType || assetMimes[row.asset] || 'application/pdf';
        const copy = new Uint8Array(bytes.byteLength);
        copy.set(bytes);
        restored.push({
          id: row.id,
          name: row.name || 'Livro sem título',
          addedAt: Number(row.addedAt) || Date.now(),
          blob: new Blob([copy], { type: mime }),
        });
      }
      await idbReplaceAll(BOOKS_DB.name, BOOKS_DB.store, restored);
    }
  }

  return { restoredCategories: uniqueCats, warnings };
}
