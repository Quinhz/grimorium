import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  auth,
  db,
  flushUserUsageCounters,
  formatFriendlyFirebaseError,
  isQuotaExhaustedError,
  type YukiUserPublicDoc,
} from '../firebase';
import type {
  Character,
  MasterChannelMessage,
  MesaMsgAccount,
  MesaMsgGroup,
  MesaMsgThread,
  MusgaTrack,
  P2PMessage,
} from '../types';
import type { PeerLink } from './p2p';
import {
  isIdbMediaRef,
  readAllMediaMap,
  resolveMediaForP2P,
} from './msgMediaDb';

export const ONLINE_ROOM_QR_PREFIX = 'YKM:';
const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_PACKET_UTF8_BYTES = 7900; // Strictly below firestore.rules limit of 8192 bytes
const MEDIA_TOKEN_PREFIX = 'ymedia:';
const MEDIA_CHUNK_CHARS = 248_000; // Safely below 262,144 byte chunk rule limit
const MAX_MEDIA_CHUNKS = 64; // Up to ~15.8 MB serialized (~11.8 MB binary)
const UPLOAD_WRITE_BATCH_SIZE = 16; // ~3.97 MB per writeBatch.commit() (< 10 MiB Firestore limit)
const DOWNLOAD_PARALLEL_BATCH = 24;
const INLINE_MEDIA_THRESHOLD = 360;
const EPHEMERAL_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours (cleanup runs on room close too)

export type OnlinePacketKind =
  | 'roll'
  | 'sheet_patch'
  | 'msg_text'
  | 'session_snapshot'
  | 'admin_notice'
  | 'system';

export type OnlinePacketLane = 'control' | 'chat' | 'musga' | 'musga_preload';

export interface OnlineRoomDoc {
  id: string;
  hostUid: string;
  hostDisplayName?: string;
  name: string;
  active: boolean;
  visibility?: 'public' | 'private';
  locked?: boolean;
  mode?: 'economy' | 'max';
  campaignLabel?: string;
  inviteCode?: string;
  inviteExpiresAt?: Timestamp | null;
  boostUntil?: Timestamp | null;
  boostMaxMembers?: number;
  memberCount: number;
  maxMembers: number;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface OnlineMemberDoc {
  uid: string;
  displayName: string;
  characterName: string;
  role: 'host' | 'player';
  status: 'active' | 'kicked';
  muted?: boolean;
  bannedUntil?: Timestamp | null;
  pingMs?: number;
  packetsSession?: number;
  bytesSession?: number;
  joinedAt?: Timestamp | null;
}

// Batched local counters so tracking usage does NOT double Firestore writes.
interface PendingUsage {
  packets: number;
  writes: number;
  reads: number;
  mediaBytes: number;
  roomPackets: Map<string, number>;
  roomBytes: Map<string, number>;
}

const pendingUsage: PendingUsage = {
  packets: 0,
  writes: 0,
  reads: 0,
  mediaBytes: 0,
  roomPackets: new Map(),
  roomBytes: new Map(),
};

let flushTimer: ReturnType<typeof setTimeout> | null = null;
let onQuotaExhaustedCb: (() => void) | null = null;
let onUserDocFlushedCb: ((doc: YukiUserPublicDoc) => void) | null = null;
let quotaExhaustedDetected = false;

export function setOnlineQuotaCallbacks(opts: {
  onQuotaExhausted?: () => void;
  onUserDocFlushed?: (doc: YukiUserPublicDoc) => void;
}): void {
  onQuotaExhaustedCb = opts.onQuotaExhausted ?? null;
  onUserDocFlushedCb = opts.onUserDocFlushed ?? null;
}

export function resetQuotaExhaustedFlag(): void {
  quotaExhaustedDetected = false;
}

function handleMaybeQuotaError(err: unknown): void {
  if (isQuotaExhaustedError(err) && !quotaExhaustedDetected) {
    quotaExhaustedDetected = true;
    onQuotaExhaustedCb?.();
  }
}

export function trackOnlineUsage(params: {
  roomId?: string;
  packets?: number;
  writes?: number;
  reads?: number;
  mediaBytes?: number;
}): void {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const p = params.packets ?? 0;
  const w = params.writes ?? 0;
  const r = params.reads ?? 0;
  const b = params.mediaBytes ?? 0;
  pendingUsage.packets += p;
  pendingUsage.writes += w;
  pendingUsage.reads += r;
  pendingUsage.mediaBytes += b;
  if (params.roomId && (p > 0 || b > 0)) {
    pendingUsage.roomPackets.set(
      params.roomId,
      (pendingUsage.roomPackets.get(params.roomId) || 0) + p
    );
    pendingUsage.roomBytes.set(
      params.roomId,
      (pendingUsage.roomBytes.get(params.roomId) || 0) + b
    );
  }
  if (pendingUsage.packets >= 12 || pendingUsage.writes >= 20) {
    void flushOnlineUsageNow(params.roomId);
    return;
  }
  if (!flushTimer) {
    flushTimer = setTimeout(() => {
      flushTimer = null;
      void flushOnlineUsageNow(params.roomId);
    }, 20_000);
  }
}

export async function flushOnlineUsageNow(activeRoomId?: string): Promise<void> {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  const uid = auth.currentUser?.uid;
  if (!uid) return;

  const deltaPackets = pendingUsage.packets;
  const deltaWrites = pendingUsage.writes;
  const deltaReads = pendingUsage.reads;
  const deltaMediaBytes = pendingUsage.mediaBytes;

  pendingUsage.packets = 0;
  pendingUsage.writes = 0;
  pendingUsage.reads = 0;
  pendingUsage.mediaBytes = 0;

  if (deltaPackets > 0 || deltaWrites > 0 || deltaReads > 0 || deltaMediaBytes > 0) {
    const updated = await flushUserUsageCounters({
      uid,
      deltaPackets,
      deltaWrites,
      deltaReads,
      deltaMediaBytes,
    });
    if (updated) {
      onUserDocFlushedCb?.(updated);
    }
  }

  const targetRoomIds = activeRoomId
    ? [activeRoomId]
    : Array.from(new Set([...pendingUsage.roomPackets.keys(), ...pendingUsage.roomBytes.keys()]));

  for (const rid of targetRoomIds) {
    const rp = pendingUsage.roomPackets.get(rid) || 0;
    const rb = pendingUsage.roomBytes.get(rid) || 0;
    if (rp <= 0 && rb <= 0) continue;
    pendingUsage.roomPackets.delete(rid);
    pendingUsage.roomBytes.delete(rid);
    try {
      const mRef = doc(db, 'rooms', rid, 'members', uid);
      const snap = await getDoc(mRef);
      if (snap.exists()) {
        const data = snap.data() as OnlineMemberDoc;
        await updateDoc(mRef, {
          packetsSession: Math.min(100000, (Number(data.packetsSession) || 0) + rp),
          bytesSession: Math.min(2000000000, (Number(data.bytesSession) || 0) + rb),
        });
      }
    } catch {
      // ignore transient room usage flush error
    }
  }
}

export function withTimeoutAndAbort<T>(
  promise: Promise<T>,
  timeoutMs: number,
  signal?: AbortSignal,
  timeoutMessage = 'A operação na nuvem demorou demais para responder.'
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
    };
    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Operação cancelada.'));
    };
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(timeoutMessage));
    }, timeoutMs);

    if (signal?.aborted) {
      onAbort();
      return;
    }
    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }
    promise.then(
      (value) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(value);
      },
      (err) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      }
    );
  });
}

interface OnlinePacketDoc {
  id: string;
  fromUid: string;
  toUid: string;
  kind: OnlinePacketKind;
  payload: string;
  createdAt?: Timestamp | null;
  expiresAt?: Timestamp | null;
}

interface OnlinePacketEnvelope {
  __ykp: 1;
  fs?: string; // from session id
  ts?: string; // target session id or '*'
  st?: number; // optional host server-calibrated send timestamp (ms)
  m: P2PMessage;
}

interface RoomMediaChunkDoc {
  id: string;
  transferId: string;
  index: number;
  total: number;
  fromUid: string;
  toUid: string;
  data: string;
  createdAt?: Timestamp | null;
  expiresAt?: Timestamp | null;
}

interface RoomMediaCache {
  hashToToken: Map<string, string>;
  tokenToData: Map<string, string>;
  pendingUploads: Map<string, Promise<string | null>>;
  pendingDownloads: Map<string, Promise<string | undefined>>;
  trackedChunkIds: Set<string>;
}

const roomMediaCaches = new Map<string, RoomMediaCache>();
const sendQueues = new Map<string, Promise<boolean>>();
const roomServerOffsetMs = new Map<string, number>();

function getRoomMediaCache(roomId: string): RoomMediaCache {
  let cache = roomMediaCaches.get(roomId);
  if (!cache) {
    cache = {
      hashToToken: new Map(),
      tokenToData: new Map(),
      pendingUploads: new Map(),
      pendingDownloads: new Map(),
      trackedChunkIds: new Set(),
    };
    roomMediaCaches.set(roomId, cache);
  }
  return cache;
}

export function createOnlineSessionId(): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 10)
      : Math.random().toString(36).slice(2, 12);
  return `s_${rand}`;
}

function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

function makePacketId(): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 12);
  return `p_${Date.now().toString(36)}_${rand}`;
}

function makeTransferId(): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 10)
      : Math.random().toString(36).slice(2, 12);
  return `m_${Date.now().toString(36)}_${rand}`;
}

function isMediaToken(val: unknown): val is string {
  return (
    typeof val === 'string' &&
    /^ymedia:[a-zA-Z0-9_-]{4,48}:[1-9][0-9]*$/.test(val)
  );
}

function parseMediaToken(token: string): { transferId: string; total: number } | null {
  if (!isMediaToken(token)) return null;
  const rest = token.slice(MEDIA_TOKEN_PREFIX.length);
  const sep = rest.lastIndexOf(':');
  if (sep <= 0) return null;
  const transferId = rest.slice(0, sep);
  const total = Number(rest.slice(sep + 1));
  if (!Number.isInteger(total) || total < 1 || total > MAX_MEDIA_CHUNKS) {
    return null;
  }
  return { transferId, total };
}

function fingerprintMedia(data: string): string {
  const len = data.length;
  let h1 = 2166136261 >>> 0;
  let h2 = 5381 >>> 0;
  const step = Math.max(1, Math.floor(len / 4096));
  for (let i = 0; i < len; i += step) {
    const c = data.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 16777619) >>> 0;
    h2 = ((h2 << 5) + h2 + c) >>> 0;
  }
  const head = data.slice(0, 24);
  const tail = data.slice(-24);
  return `${len.toString(36)}_${h1.toString(36)}_${h2.toString(36)}_${head}_${tail}`;
}

async function resolveMediaSource(raw?: string): Promise<string | undefined> {
  if (!raw) return undefined;
  if (isMediaToken(raw)) return raw;
  const fromMem = resolveMediaForP2P(raw);
  if (fromMem) return fromMem;
  if (isIdbMediaRef(raw)) {
    const all = await readAllMediaMap();
    return all.get(raw);
  }
  return undefined;
}

async function offloadMediaValue(
  ctx: { roomId: string; fromUid: string; toUid: string },
  raw?: string
): Promise<string | undefined> {
  if (!raw) return undefined;
  if (isMediaToken(raw)) return raw;

  const resolved = await resolveMediaSource(raw);
  if (!resolved) return undefined;
  if (resolved.length <= INLINE_MEDIA_THRESHOLD) return resolved;

  const total = Math.ceil(resolved.length / MEDIA_CHUNK_CHARS);
  if (total > MAX_MEDIA_CHUNKS) return undefined;

  const cache = getRoomMediaCache(ctx.roomId);
  const fp = fingerprintMedia(resolved);

  const cachedToken = cache.hashToToken.get(fp);
  if (cachedToken) {
    cache.tokenToData.set(cachedToken, resolved);
    return cachedToken;
  }

  const inflight = cache.pendingUploads.get(fp);
  if (inflight) {
    const token = await inflight;
    return token ?? undefined;
  }

  const uploadPromise = (async (): Promise<string | null> => {
    const transferId = makeTransferId();
    const token = `${MEDIA_TOKEN_PREFIX}${transferId}:${total}`;
    const expiresAt = Timestamp.fromMillis(Date.now() + EPHEMERAL_TTL_MS);
    const createdChunkIds: string[] = [];

    try {
      for (let start = 0; start < total; start += UPLOAD_WRITE_BATCH_SIZE) {
        const wb = writeBatch(db);
        const end = Math.min(total, start + UPLOAD_WRITE_BATCH_SIZE);
        for (let i = start; i < end; i++) {
          const chunkId = `${transferId}_${i}`;
          const slice = resolved.slice(i * MEDIA_CHUNK_CHARS, (i + 1) * MEDIA_CHUNK_CHARS);
          const chunkRef = doc(db, 'rooms', ctx.roomId, 'media', chunkId);
          createdChunkIds.push(chunkId);
          cache.trackedChunkIds.add(chunkId);
          wb.set(chunkRef, {
            id: chunkId,
            transferId,
            index: i,
            total,
            fromUid: ctx.fromUid,
            toUid: ctx.toUid || '*',
            data: slice,
            createdAt: serverTimestamp(),
            expiresAt,
          });
        }
        await wb.commit();
      }
      cache.tokenToData.set(token, resolved);
      cache.hashToToken.set(fp, token);
      trackOnlineUsage({
        roomId: ctx.roomId,
        writes: total,
        mediaBytes: resolved.length,
      });
      return token;
    } catch (err) {
      handleMaybeQuotaError(err);
      if (import.meta.env.DEV) {
        console.warn('Online media chunk upload failed:', formatFriendlyFirebaseError(err));
      }
      await Promise.all(
        createdChunkIds.map((cid) =>
          deleteDoc(doc(db, 'rooms', ctx.roomId, 'media', cid)).catch(() => {})
        )
      );
      return null;
    } finally {
      cache.pendingUploads.delete(fp);
    }
  })();

  cache.pendingUploads.set(fp, uploadPromise);
  const result = await uploadPromise;
  return result ?? undefined;
}

async function restoreMediaValue(
  roomId: string,
  val?: string
): Promise<string | undefined> {
  if (!val) return undefined;
  if (!isMediaToken(val)) return val;

  const parsed = parseMediaToken(val);
  if (!parsed) return undefined;

  const cache = getRoomMediaCache(roomId);
  const cached = cache.tokenToData.get(val);
  if (cached) return cached;

  const inflight = cache.pendingDownloads.get(val);
  if (inflight) return inflight;

  const downloadPromise = (async (): Promise<string | undefined> => {
    try {
      const parts: string[] = new Array(parsed.total);
      const retryDelaysMs = [0, 350, 800, 1600];
      for (let start = 0; start < parsed.total; start += DOWNLOAD_PARALLEL_BATCH) {
        const batchIndices: number[] = [];
        for (let i = start; i < Math.min(parsed.total, start + DOWNLOAD_PARALLEL_BATCH); i++) {
          batchIndices.push(i);
        }
        let batchOk = false;
        for (let attempt = 0; attempt < retryDelaysMs.length; attempt++) {
          const delay = retryDelaysMs[attempt];
          if (delay > 0) {
            await new Promise((res) => setTimeout(res, delay));
          }
          try {
            const snaps = await Promise.all(
              batchIndices.map((idx) => {
                const chunkId = `${parsed.transferId}_${idx}`;
                cache.trackedChunkIds.add(chunkId);
                return getDoc(doc(db, 'rooms', roomId, 'media', chunkId));
              })
            );
            let missing = false;
            for (let j = 0; j < batchIndices.length; j++) {
              const snap = snaps[j];
              const data = snap.exists() ? (snap.data() as RoomMediaChunkDoc) : null;
              if (!data || typeof data.data !== 'string') {
                missing = true;
                break;
              }
              parts[batchIndices[j]] = data.data;
            }
            if (!missing) {
              batchOk = true;
              break;
            }
          } catch {
            // retry on transient Firestore error
          }
        }
        if (!batchOk) {
          return undefined;
        }
      }
      const assembled = parts.join('');
      if (!assembled) return undefined;
      cache.tokenToData.set(val, assembled);
      cache.hashToToken.set(fingerprintMedia(assembled), val);
      return assembled;
    } catch (err) {
      if (import.meta.env.DEV) {
        console.warn('Online media chunk restore failed:', formatFriendlyFirebaseError(err));
      }
      return undefined;
    } finally {
      cache.pendingDownloads.delete(val);
    }
  })();

  cache.pendingDownloads.set(val, downloadPromise);
  return downloadPromise;
}

export async function cleanupOnlineRoomMedia(roomId: string): Promise<void> {
  roomServerOffsetMs.delete(roomId);
  const cache = roomMediaCaches.get(roomId);
  if (!cache) return;
  const ids = Array.from(cache.trackedChunkIds);
  roomMediaCaches.delete(roomId);
  if (ids.length === 0) return;

  const BATCH_SIZE = 20;
  for (let i = 0; i < ids.length; i += BATCH_SIZE) {
    const slice = ids.slice(i, i + BATCH_SIZE);
    await Promise.all(
      slice.map((cid) =>
        deleteDoc(doc(db, 'rooms', roomId, 'media', cid)).catch(() => {})
      )
    );
  }
}

export function generateOnlineRoomCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
  }
  return `MK-${code}`;
}

export function formatOnlineRoomQrValue(roomId: string): string {
  return `${ONLINE_ROOM_QR_PREFIX}${roomId.trim().toUpperCase()}`;
}

export function parseOnlineRoomInput(raw: string): string | null {
  const trimmed = raw.trim().toUpperCase();
  if (!trimmed) return null;
  if (
    trimmed.startsWith('YK1:') ||
    trimmed.startsWith('YK2:') ||
    trimmed.startsWith('YK3:')
  ) {
    return null;
  }
  const idxPrefix = trimmed.indexOf(ONLINE_ROOM_QR_PREFIX);
  const candidate =
    idxPrefix !== -1
      ? trimmed.slice(idxPrefix + ONLINE_ROOM_QR_PREFIX.length).trim()
      : trimmed;
  const cleaned = candidate.replace(/[^A-Z0-9-]/g, '');
  if (cleaned.length < 4 || cleaned.length > 32) return null;
  if (!/^[A-Z0-9-]+$/.test(cleaned)) return null;
  return cleaned;
}

export function compactCharacterForPacket(
  char: Character,
  maxBytes = 6600,
  preservePortraits = false
): Character {
  let compact: Character = {
    ...char,
    portraitImage: preservePortraits ? char.portraitImage || '' : '',
    extra: {
      ...char.extra,
      portrait: preservePortraits ? char.extra?.portrait || '' : '',
    },
  };

  if (utf8ByteLength(JSON.stringify(compact)) <= maxBytes) {
    return compact;
  }

  const trimText = (s: string | undefined, maxLen: number) =>
    typeof s === 'string' && s.length > maxLen ? `${s.slice(0, maxLen)}…` : s || '';

  compact = {
    ...compact,
    extra: {
      ...compact.extra,
      notes: trimText(compact.extra.notes, 320),
      events: trimText(compact.extra.events, 320),
      pastExp: trimText(compact.extra.pastExp, 200),
      relationships: trimText(compact.extra.relationships, 200),
    },
    customData: compact.customData
      ? {
          ...compact.customData,
          notes: trimText(compact.customData.notes, 320),
        }
      : undefined,
  };

  if (utf8ByteLength(JSON.stringify(compact)) <= maxBytes) {
    return compact;
  }

  compact = {
    ...compact,
    personas: compact.personas.map((p) => ({
      ...p,
      naturalAbility: trimText(p.naturalAbility, 140),
      spells: p.spells.map((sp) => ({
        ...sp,
        effect: trimText(sp.effect, 120),
      })),
    })),
  };

  if (utf8ByteLength(JSON.stringify(compact)) <= maxBytes || !preservePortraits) {
    return compact;
  }

  return {
    ...compact,
    portraitImage: '',
    extra: { ...compact.extra, portrait: '' },
  };
}

function packetKindForMessage(msg: P2PMessage): OnlinePacketKind {
  switch (msg.type) {
    case 'mesa:roll':
      return 'roll';
    case 'player:sync_character':
    case 'host:update_character':
      return 'sheet_patch';
    case 'hello':
    case 'host:welcome':
    case 'mesa:feed_sync':
      return 'session_snapshot';
    case 'mesa:msg_send':
    case 'mesa:msg_sync':
    case 'mesa:msg_delete':
    case 'mesa:msg_thread_removed':
    case 'mesa:group_send':
    case 'mesa:group_sync':
    case 'mesa:group_delete':
    case 'mesa:group_removed':
    case 'mesa:channel_post':
    case 'mesa:channel_sync':
    case 'mesa:channel_delete':
    case 'mesa:channel_clear':
    case 'mesa:meta_general_post':
    case 'mesa:meta_general_sync':
    case 'mesa:meta_general_delete':
    case 'mesa:meta_general_clear':
    case 'msg:hello':
    case 'msg:text':
    case 'msg:ack':
    case 'msg:read':
    case 'msg:delete':
    case 'msg:typing':
      return 'msg_text';
    default:
      return 'system';
  }
}

function laneForMessage(
  msg: P2PMessage,
  explicit?: OnlinePacketLane
): OnlinePacketLane {
  if (explicit) return explicit;
  switch (msg.type) {
    case 'musga:track_data':
    case 'musga:sync_state':
    case 'musga:sfx':
    case 'musga:stop':
      return 'musga';
    case 'mesa:msg_send':
    case 'mesa:msg_sync':
    case 'mesa:group_send':
    case 'mesa:group_sync':
    case 'mesa:channel_post':
    case 'mesa:channel_sync':
    case 'mesa:meta_general_post':
    case 'mesa:meta_general_sync':
    case 'msg:hello':
    case 'msg:text':
      return 'chat';
    default:
      return 'control';
  }
}

function fitsPacketEnvelope(msg: P2PMessage): boolean {
  const envelope: OnlinePacketEnvelope = { __ykp: 1, m: msg };
  return utf8ByteLength(JSON.stringify(envelope)) <= MAX_PACKET_UTF8_BYTES - 120;
}

async function prepareMessageForPacket(
  ctx: { roomId: string; fromUid: string; toUid: string },
  msg: P2PMessage
): Promise<P2PMessage | null> {
  const offload = (val?: string) => offloadMediaValue(ctx, val);

  if (
    msg.type === 'hello' ||
    msg.type === 'player:sync_character' ||
    msg.type === 'host:update_character'
  ) {
    const portraitTok = msg.character.portraitImage
      ? await offload(msg.character.portraitImage)
      : '';
    const extraPortraitTok = msg.character.extra?.portrait
      ? await offload(msg.character.extra.portrait)
      : '';
    const withTokens: Character = {
      ...msg.character,
      portraitImage: portraitTok || '',
      extra: {
        ...msg.character.extra,
        portrait: extraPortraitTok || '',
      },
    };
    const compacted = compactCharacterForPacket(
      withTokens,
      msg.type === 'host:update_character' ? 6500 : 6600,
      true
    );
    const candidate: P2PMessage = { ...msg, character: compacted };
    return fitsPacketEnvelope(candidate) ? candidate : null;
  }

  if (msg.type === 'host:welcome' || msg.type === 'mesa:feed_sync') {
    for (const count of [25, 18, 12, 6, 3]) {
      const candidate: P2PMessage = {
        ...msg,
        feed: (msg.feed || []).slice(0, count),
      };
      if (fitsPacketEnvelope(candidate)) return candidate;
    }
    return null;
  }

  if (msg.type === 'musga:track_data') {
    const audioTok = await offload(msg.track.audioDataUrl);
    if (!audioTok) return null;
    const coverTok = msg.track.coverDataUrl
      ? await offload(msg.track.coverDataUrl)
      : undefined;
    const candidate: P2PMessage = {
      type: 'musga:track_data',
      track: {
        ...msg.track,
        audioDataUrl: audioTok,
        coverDataUrl: coverTok,
      },
    };
    return fitsPacketEnvelope(candidate) ? candidate : null;
  }

  if (msg.type === 'musga:sfx') {
    let trackWithTokens: MusgaTrack | undefined;
    if (msg.track) {
      const audioTok = await offload(msg.track.audioDataUrl);
      if (audioTok) {
        const coverTok = msg.track.coverDataUrl
          ? await offload(msg.track.coverDataUrl)
          : undefined;
        trackWithTokens = {
          ...msg.track,
          audioDataUrl: audioTok,
          coverDataUrl: coverTok,
        };
      }
    }
    const candidate: P2PMessage = {
      type: 'musga:sfx',
      trackId: msg.trackId,
      masterVolume: msg.masterVolume,
      track: trackWithTokens,
    };
    return fitsPacketEnvelope(candidate) ? candidate : null;
  }

  if (msg.type === 'musga:sync_state') {
    // Strip heavy cover from periodic sync_state (cover is carried once inside musga:track_data)
    const candidate: P2PMessage = {
      ...msg,
      state: {
        ...msg.state,
        trackMeta: msg.state.trackMeta
          ? { ...msg.state.trackMeta, coverDataUrl: undefined }
          : undefined,
      },
    };
    return fitsPacketEnvelope(candidate) ? candidate : null;
  }

  if (msg.type === 'msg:hello') {
    const avatarTok = msg.avatar ? await offload(msg.avatar) : undefined;
    const candidate: P2PMessage = { ...msg, avatar: avatarTok };
    return fitsPacketEnvelope(candidate) ? candidate : null;
  }

  if (
    msg.type === 'msg:text' ||
    msg.type === 'mesa:msg_send' ||
    msg.type === 'mesa:group_send'
  ) {
    const imgTok = msg.imageDataUrl ? await offload(msg.imageDataUrl) : undefined;
    const audTok = msg.audioDataUrl ? await offload(msg.audioDataUrl) : undefined;
    if (msg.imageDataUrl && !imgTok) return null;
    if (msg.audioDataUrl && !audTok) return null;
    const candidate: P2PMessage = {
      ...msg,
      imageDataUrl: imgTok,
      audioDataUrl: audTok,
    };
    if (fitsPacketEnvelope(candidate)) return candidate;
    if (typeof candidate.text === 'string' && candidate.text.length > 1500) {
      const trimmed: P2PMessage = {
        ...candidate,
        text: `${candidate.text.slice(0, 1500)}…`,
      };
      if (fitsPacketEnvelope(trimmed)) return trimmed;
    }
    return null;
  }

  if (msg.type === 'mesa:channel_post' || msg.type === 'mesa:meta_general_post') {
    const imgTok = msg.message.imageDataUrl
      ? await offload(msg.message.imageDataUrl)
      : undefined;
    const audTok = msg.message.audioDataUrl
      ? await offload(msg.message.audioDataUrl)
      : undefined;
    if (msg.message.imageDataUrl && !imgTok) return null;
    if (msg.message.audioDataUrl && !audTok) return null;
    const candidate: P2PMessage = {
      ...msg,
      message: {
        ...msg.message,
        imageDataUrl: imgTok,
        audioDataUrl: audTok,
      },
    };
    return fitsPacketEnvelope(candidate) ? candidate : null;
  }

  if (msg.type === 'mesa:channel_sync' || msg.type === 'mesa:meta_general_sync') {
    const recent = (msg.messages || []).slice(-24);
    const preparedMsgs: MasterChannelMessage[] = await Promise.all(
      recent.map(async (m) => ({
        ...m,
        imageDataUrl: m.imageDataUrl ? await offload(m.imageDataUrl) : undefined,
        audioDataUrl: m.audioDataUrl ? await offload(m.audioDataUrl) : undefined,
      }))
    );
    for (const count of [24, 16, 10, 6, 3, 1]) {
      const candidate: P2PMessage = {
        ...msg,
        messages: preparedMsgs.slice(-count),
      };
      if (fitsPacketEnvelope(candidate)) return candidate;
    }
    return null;
  }

  if (msg.type === 'mesa:msg_sync') {
    const preparedAccounts: MesaMsgAccount[] = await Promise.all(
      (msg.accounts || []).map(async (a) => ({
        ...a,
        avatar: a.avatar ? await offload(a.avatar) : undefined,
      }))
    );
    const recentThreads = (msg.threads || []).slice(-10);
    const preparedThreads: MesaMsgThread[] = await Promise.all(
      recentThreads.map(async (t) => ({
        ...t,
        messages: await Promise.all(
          t.messages.slice(-14).map(async (m) => ({
            ...m,
            imageDataUrl: m.imageDataUrl ? await offload(m.imageDataUrl) : undefined,
            audioDataUrl: m.audioDataUrl ? await offload(m.audioDataUrl) : undefined,
          }))
        ),
      }))
    );

    const caps: Array<[number, number, boolean]> = [
      [10, 14, true],
      [8, 10, true],
      [5, 8, true],
      [3, 5, true],
      [2, 3, true],
      [1, 2, false],
    ];
    for (const [tCap, mCap, keepAvatars] of caps) {
      const candidate: P2PMessage = {
        ...msg,
        accounts: keepAvatars
          ? preparedAccounts
          : preparedAccounts.map((a) => ({ ...a, avatar: undefined })),
        threads: preparedThreads.slice(-tCap).map((t) => ({
          ...t,
          messages: t.messages.slice(-mCap),
        })),
      };
      if (fitsPacketEnvelope(candidate)) return candidate;
    }
    return null;
  }

  if (msg.type === 'mesa:group_sync') {
    const preparedAccounts: MesaMsgAccount[] = await Promise.all(
      (msg.accounts || []).map(async (a) => ({
        ...a,
        avatar: a.avatar ? await offload(a.avatar) : undefined,
      }))
    );
    const recentGroups = (msg.groups || []).slice(-8);
    const preparedGroups: MesaMsgGroup[] = await Promise.all(
      recentGroups.map(async (g) => ({
        ...g,
        avatar: g.avatar ? await offload(g.avatar) : undefined,
        messages: await Promise.all(
          g.messages.slice(-14).map(async (m) => ({
            ...m,
            senderAvatar: m.senderAvatar ? await offload(m.senderAvatar) : undefined,
            imageDataUrl: m.imageDataUrl ? await offload(m.imageDataUrl) : undefined,
            audioDataUrl: m.audioDataUrl ? await offload(m.audioDataUrl) : undefined,
          }))
        ),
      }))
    );

    const caps: Array<[number, number, boolean]> = [
      [8, 14, true],
      [6, 10, true],
      [4, 8, true],
      [2, 5, true],
      [1, 3, false],
    ];
    for (const [gCap, mCap, keepAvatars] of caps) {
      const candidate: P2PMessage = {
        ...msg,
        accounts: keepAvatars
          ? preparedAccounts
          : preparedAccounts.map((a) => ({ ...a, avatar: undefined })),
        groups: preparedGroups.slice(-gCap).map((g) => ({
          ...g,
          avatar: keepAvatars ? g.avatar : undefined,
          messages: g.messages.slice(-mCap).map((m) => ({
            ...m,
            senderAvatar: keepAvatars ? m.senderAvatar : undefined,
          })),
        })),
      };
      if (fitsPacketEnvelope(candidate)) return candidate;
    }
    return null;
  }

  return fitsPacketEnvelope(msg) ? msg : null;
}

function packetNeedsMediaRestore(msg: P2PMessage): boolean {
  switch (msg.type) {
    case 'hello':
    case 'player:sync_character':
    case 'host:update_character':
      return isMediaToken(msg.character.portraitImage) || isMediaToken(msg.character.extra?.portrait);
    case 'musga:track_data':
      return isMediaToken(msg.track.audioDataUrl) || isMediaToken(msg.track.coverDataUrl);
    case 'musga:sfx':
      return Boolean(msg.track && (isMediaToken(msg.track.audioDataUrl) || isMediaToken(msg.track.coverDataUrl)));
    case 'musga:sync_state':
      return isMediaToken(msg.state.trackMeta?.coverDataUrl);
    case 'msg:hello':
      return isMediaToken(msg.avatar);
    case 'msg:text':
    case 'mesa:msg_send':
    case 'mesa:group_send':
      return isMediaToken(msg.imageDataUrl) || isMediaToken(msg.audioDataUrl);
    case 'mesa:channel_post':
    case 'mesa:meta_general_post':
      return isMediaToken(msg.message.imageDataUrl) || isMediaToken(msg.message.audioDataUrl);
    case 'mesa:channel_sync':
    case 'mesa:meta_general_sync':
    case 'mesa:msg_sync':
    case 'mesa:group_sync':
      return true;
    default:
      return false;
  }
}

async function restorePacketMessage(
  roomId: string,
  msg: P2PMessage
): Promise<P2PMessage | null> {
  const restore = (val?: string) => restoreMediaValue(roomId, val);

  if (
    msg.type === 'hello' ||
    msg.type === 'player:sync_character' ||
    msg.type === 'host:update_character'
  ) {
    const [portraitImage, extraPortrait] = await Promise.all([
      msg.character.portraitImage ? restore(msg.character.portraitImage) : Promise.resolve(''),
      msg.character.extra?.portrait ? restore(msg.character.extra.portrait) : Promise.resolve(''),
    ]);
    return {
      ...msg,
      character: {
        ...msg.character,
        portraitImage: portraitImage || '',
        extra: {
          ...msg.character.extra,
          portrait: extraPortrait || '',
        },
      },
    };
  }

  if (msg.type === 'musga:track_data') {
    const [audioDataUrl, coverDataUrl] = await Promise.all([
      restore(msg.track.audioDataUrl),
      msg.track.coverDataUrl ? restore(msg.track.coverDataUrl) : Promise.resolve(undefined),
    ]);
    if (!audioDataUrl) return null;
    return {
      type: 'musga:track_data',
      track: {
        ...msg.track,
        audioDataUrl,
        coverDataUrl,
      },
    };
  }

  if (msg.type === 'musga:sfx') {
    if (!msg.track) return msg;
    const [audioDataUrl, coverDataUrl] = await Promise.all([
      restore(msg.track.audioDataUrl),
      msg.track.coverDataUrl ? restore(msg.track.coverDataUrl) : Promise.resolve(undefined),
    ]);
    return {
      ...msg,
      track: audioDataUrl
        ? {
            ...msg.track,
            audioDataUrl,
            coverDataUrl,
          }
        : undefined,
    };
  }

  if (msg.type === 'musga:sync_state') {
    if (!msg.state.trackMeta?.coverDataUrl) return msg;
    const coverDataUrl = await restore(msg.state.trackMeta.coverDataUrl);
    return {
      ...msg,
      state: {
        ...msg.state,
        trackMeta: {
          ...msg.state.trackMeta,
          coverDataUrl,
        },
      },
    };
  }

  if (msg.type === 'msg:hello') {
    if (!msg.avatar) return msg;
    return { ...msg, avatar: await restore(msg.avatar) };
  }

  if (
    msg.type === 'msg:text' ||
    msg.type === 'mesa:msg_send' ||
    msg.type === 'mesa:group_send'
  ) {
    const [imageDataUrl, audioDataUrl] = await Promise.all([
      msg.imageDataUrl ? restore(msg.imageDataUrl) : Promise.resolve(undefined),
      msg.audioDataUrl ? restore(msg.audioDataUrl) : Promise.resolve(undefined),
    ]);
    return { ...msg, imageDataUrl, audioDataUrl };
  }

  if (msg.type === 'mesa:channel_post' || msg.type === 'mesa:meta_general_post') {
    const [imageDataUrl, audioDataUrl] = await Promise.all([
      msg.message.imageDataUrl
        ? restore(msg.message.imageDataUrl)
        : Promise.resolve(undefined),
      msg.message.audioDataUrl
        ? restore(msg.message.audioDataUrl)
        : Promise.resolve(undefined),
    ]);
    return {
      ...msg,
      message: {
        ...msg.message,
        imageDataUrl,
        audioDataUrl,
      },
    };
  }

  if (msg.type === 'mesa:channel_sync' || msg.type === 'mesa:meta_general_sync') {
    const messages = await Promise.all(
      (msg.messages || []).map(async (m) => {
        const [imageDataUrl, audioDataUrl] = await Promise.all([
          m.imageDataUrl ? restore(m.imageDataUrl) : Promise.resolve(undefined),
          m.audioDataUrl ? restore(m.audioDataUrl) : Promise.resolve(undefined),
        ]);
        return { ...m, imageDataUrl, audioDataUrl };
      })
    );
    return { ...msg, messages };
  }

  if (msg.type === 'mesa:msg_sync') {
    const [accounts, threads] = await Promise.all([
      Promise.all(
        (msg.accounts || []).map(async (a) => ({
          ...a,
          avatar: a.avatar ? await restore(a.avatar) : undefined,
        }))
      ),
      Promise.all(
        (msg.threads || []).map(async (t) => ({
          ...t,
          messages: await Promise.all(
            t.messages.map(async (m) => {
              const [imageDataUrl, audioDataUrl] = await Promise.all([
                m.imageDataUrl ? restore(m.imageDataUrl) : Promise.resolve(undefined),
                m.audioDataUrl ? restore(m.audioDataUrl) : Promise.resolve(undefined),
              ]);
              return { ...m, imageDataUrl, audioDataUrl };
            })
          ),
        }))
      ),
    ]);
    return { ...msg, accounts, threads };
  }

  if (msg.type === 'mesa:group_sync') {
    const [accounts, groups] = await Promise.all([
      Promise.all(
        (msg.accounts || []).map(async (a) => ({
          ...a,
          avatar: a.avatar ? await restore(a.avatar) : undefined,
        }))
      ),
      Promise.all(
        (msg.groups || []).map(async (g) => ({
          ...g,
          avatar: g.avatar ? await restore(g.avatar) : undefined,
          messages: await Promise.all(
            g.messages.map(async (m) => {
              const [senderAvatar, imageDataUrl, audioDataUrl] = await Promise.all([
                m.senderAvatar ? restore(m.senderAvatar) : Promise.resolve(undefined),
                m.imageDataUrl ? restore(m.imageDataUrl) : Promise.resolve(undefined),
                m.audioDataUrl ? restore(m.audioDataUrl) : Promise.resolve(undefined),
              ]);
              return { ...m, senderAvatar, imageDataUrl, audioDataUrl };
            })
          ),
        }))
      ),
    ]);
    return { ...msg, accounts, groups };
  }

  return msg;
}

export async function createOnlineRoom(params: {
  hostUid: string;
  displayName: string;
  roomName?: string;
  maxMembers?: number;
  visibility?: 'public' | 'private';
  mode?: 'economy' | 'max';
  campaignLabel?: string;
  inviteTtlMinutes?: number;
  signal?: AbortSignal;
}): Promise<OnlineRoomDoc> {
  const safeDisplayName = (params.displayName || 'Mestre').trim().slice(0, 60) || 'Mestre';
  const safeRoomName =
    (params.roomName || `Mesa de ${safeDisplayName}`).trim().slice(0, 60) || 'Mesa Yuki';
  const maxMembers = Math.max(1, Math.min(30, params.maxMembers ?? 12));
  const visibility = params.visibility === 'public' ? 'public' : 'private';
  const mode = params.mode === 'max' ? 'max' : 'economy';
  const campaignLabel = (params.campaignLabel || '').trim().slice(0, 60);
  const inviteTtlMs = Math.max(5, params.inviteTtlMinutes ?? 120) * 60 * 1000;
  const inviteExpiresAt = Timestamp.fromMillis(Date.now() + inviteTtlMs);

  const run = async (): Promise<OnlineRoomDoc> => {
    let roomId = generateOnlineRoomCode();
    for (let i = 0; i < 4; i++) {
      if (params.signal?.aborted) throw new Error('Operação cancelada.');
      const candidateRef = doc(db, 'rooms', roomId);
      const existing = await getDoc(candidateRef).catch(() => null);
      if (!existing || !existing.exists()) break;
      roomId = generateOnlineRoomCode();
    }

    if (params.signal?.aborted) throw new Error('Operação cancelada.');

    const roomRef = doc(db, 'rooms', roomId);
    const roomPayload: Record<string, unknown> = {
      id: roomId,
      hostUid: params.hostUid,
      hostDisplayName: safeDisplayName,
      name: safeRoomName,
      active: true,
      visibility,
      locked: false,
      mode,
      inviteExpiresAt,
      memberCount: 1,
      maxMembers,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (campaignLabel) roomPayload.campaignLabel = campaignLabel;

    await setDoc(roomRef, roomPayload);

    const hostMemberRef = doc(db, 'rooms', roomId, 'members', params.hostUid);
    await setDoc(hostMemberRef, {
      uid: params.hostUid,
      displayName: safeDisplayName,
      characterName: 'Mestre',
      role: 'host',
      status: 'active',
      muted: false,
      packetsSession: 0,
      bytesSession: 0,
      joinedAt: serverTimestamp(),
    });

    trackOnlineUsage({ roomId, writes: 2, reads: 1 });

    return {
      id: roomId,
      hostUid: params.hostUid,
      hostDisplayName: safeDisplayName,
      name: safeRoomName,
      active: true,
      visibility,
      locked: false,
      mode,
      campaignLabel: campaignLabel || undefined,
      inviteExpiresAt,
      memberCount: 1,
      maxMembers,
    };
  };

  try {
    return await withTimeoutAndAbort(
      run(),
      15_000,
      params.signal,
      'A criação da Mesa online demorou demais. Verifique sua internet ou a cota gratuita e tente novamente.'
    );
  } catch (err) {
    handleMaybeQuotaError(err);
    throw err;
  }
}

export async function joinOnlineRoom(params: {
  rawCode: string;
  uid: string;
  displayName: string;
  characterName: string;
  signal?: AbortSignal;
}): Promise<OnlineRoomDoc> {
  const roomId = parseOnlineRoomInput(params.rawCode);
  if (!roomId) {
    throw new Error('Código da Mesa inválido. Use o formato MK-XXXXXX ou leia o QR da Mesa.');
  }

  const run = async (): Promise<OnlineRoomDoc> => {
    const roomRef = doc(db, 'rooms', roomId);
    const roomSnap = await getDoc(roomRef);
    if (!roomSnap.exists()) {
      throw new Error('Mesa não encontrada. Confira o código com o Mestre.');
    }

    const room = roomSnap.data() as OnlineRoomDoc;
    if (!room.active) {
      throw new Error('Esta Mesa online já foi encerrada pelo Mestre.');
    }

    const safeDisplayName = (params.displayName || 'Jogador').trim().slice(0, 60) || 'Jogador';
    const safeCharName = (params.characterName || 'Personagem').trim().slice(0, 60) || 'Personagem';

    const memberRef = doc(db, 'rooms', roomId, 'members', params.uid);
    const memberSnap = await getDoc(memberRef).catch(() => null);

    if (memberSnap && memberSnap.exists()) {
      const existingMember = memberSnap.data() as OnlineMemberDoc;
      if (existingMember.status === 'kicked') {
        const bannedMs = existingMember.bannedUntil?.toMillis?.() ?? 0;
        if (bannedMs > Date.now()) {
          throw new Error('Você está temporariamente afastado desta Mesa pelo Mestre.');
        }
        throw new Error('Você foi removido desta Mesa pelo Mestre.');
      }
      await updateDoc(memberRef, {
        displayName: safeDisplayName,
        characterName: safeCharName,
      });
    } else {
      if (room.hostUid !== params.uid && room.locked) {
        throw new Error('O Mestre trancou novas entradas nesta Mesa no momento.');
      }
      if (room.hostUid !== params.uid && room.memberCount >= room.maxMembers) {
        throw new Error('Esta Mesa já atingiu o limite máximo de participantes.');
      }
      try {
        await setDoc(memberRef, {
          uid: params.uid,
          displayName: safeDisplayName,
          characterName: safeCharName,
          role: room.hostUid === params.uid ? 'host' : 'player',
          status: 'active',
          muted: false,
          packetsSession: 0,
          bytesSession: 0,
          joinedAt: serverTimestamp(),
        });
      } catch (err) {
        try {
          await updateDoc(memberRef, {
            displayName: safeDisplayName,
            characterName: safeCharName,
          });
        } catch {
          throw err;
        }
      }
    }

    trackOnlineUsage({ roomId, reads: 2, writes: 1 });
    return room;
  };

  try {
    return await withTimeoutAndAbort(
      run(),
      15_000,
      params.signal,
      'A entrada na Mesa online demorou demais. Verifique sua internet ou tente novamente.'
    );
  } catch (err) {
    handleMaybeQuotaError(err);
    throw err;
  }
}

export async function getOnlineRoomMeta(
  rawCode: string,
  signal?: AbortSignal
): Promise<OnlineRoomDoc | null> {
  const roomId = parseOnlineRoomInput(rawCode);
  if (!roomId) return null;
  try {
    const snap = await withTimeoutAndAbort(
      getDoc(doc(db, 'rooms', roomId)),
      12_000,
      signal,
      'A consulta à Mesa online demorou demais. Verifique sua internet e tente novamente.'
    );
    if (!snap.exists()) return null;
    trackOnlineUsage({ roomId, reads: 1 });
    return snap.data() as OnlineRoomDoc;
  } catch (err) {
    handleMaybeQuotaError(err);
    throw err;
  }
}

export async function rejoinOnlineRoomAsHost(params: {
  roomId: string;
  hostUid: string;
  displayName: string;
  reopenIfClosed?: boolean;
  canUseMaxMode?: boolean;
  inviteTtlMinutes?: number;
  signal?: AbortSignal;
}): Promise<OnlineRoomDoc> {
  const roomId = parseOnlineRoomInput(params.roomId);
  if (!roomId) {
    throw new Error('Código da Mesa inválido.');
  }

  const run = async (): Promise<OnlineRoomDoc> => {
    const roomRef = doc(db, 'rooms', roomId);
    const roomSnap = await getDoc(roomRef);
    if (!roomSnap.exists()) {
      throw new Error('Esta Mesa não existe mais no servidor.');
    }

    const room = roomSnap.data() as OnlineRoomDoc;
    if (room.hostUid !== params.hostUid) {
      throw new Error('Apenas o Mestre criador desta Mesa pode reconectar como Mestre.');
    }

    const safeDisplayName =
      (params.displayName || room.hostDisplayName || 'Mestre').trim().slice(0, 60) || 'Mestre';

    let nextRoom: OnlineRoomDoc = room;

    if (!room.active) {
      if (!params.reopenIfClosed) {
        throw new Error('Esta Mesa online já foi encerrada.');
      }
      const inviteTtlMs = Math.max(5, params.inviteTtlMinutes ?? 120) * 60 * 1000;
      const currentExpMs = room.inviteExpiresAt?.toMillis?.() ?? 0;
      const nextInviteExp =
        currentExpMs > Date.now() + 10 * 60 * 1000
          ? room.inviteExpiresAt
          : Timestamp.fromMillis(Date.now() + inviteTtlMs);

      const reopenPatch: Record<string, unknown> = {
        active: true,
        locked: false,
        updatedAt: serverTimestamp(),
      };
      if (nextInviteExp) {
        reopenPatch.inviteExpiresAt = nextInviteExp;
      }
      if (room.mode === 'max' && !params.canUseMaxMode) {
        reopenPatch.mode = 'economy';
      }

      await updateDoc(roomRef, reopenPatch);
      nextRoom = {
        ...room,
        active: true,
        locked: false,
        inviteExpiresAt: nextInviteExp,
        mode: room.mode === 'max' && !params.canUseMaxMode ? 'economy' : room.mode,
      };
    } else {
      // Touch updatedAt & renew expired invite cleanly if needed
      const currentExpMs = room.inviteExpiresAt?.toMillis?.() ?? 0;
      const roomPatch: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (currentExpMs > 0 && currentExpMs <= Date.now() + 5 * 60 * 1000) {
        const nextInviteExp = Timestamp.fromMillis(
          Date.now() + Math.max(5, params.inviteTtlMinutes ?? 120) * 60 * 1000
        );
        roomPatch.inviteExpiresAt = nextInviteExp;
        nextRoom = { ...nextRoom, inviteExpiresAt: nextInviteExp };
      }
      await updateDoc(roomRef, roomPatch).catch(() => {});
    }

    const hostMemberRef = doc(db, 'rooms', roomId, 'members', params.hostUid);
    const memberSnap = await getDoc(hostMemberRef).catch(() => null);
    if (memberSnap && memberSnap.exists()) {
      await updateDoc(hostMemberRef, {
        status: 'active',
        displayName: safeDisplayName,
        characterName: 'Mestre',
      });
    } else {
      await setDoc(hostMemberRef, {
        uid: params.hostUid,
        displayName: safeDisplayName,
        characterName: 'Mestre',
        role: 'host',
        status: 'active',
        muted: false,
        packetsSession: 0,
        bytesSession: 0,
        joinedAt: serverTimestamp(),
      });
    }

    trackOnlineUsage({ roomId, reads: 2, writes: 2 });
    return nextRoom;
  };

  try {
    return await withTimeoutAndAbort(
      run(),
      15_000,
      params.signal,
      'A reconexão como Mestre demorou demais. Verifique sua internet e tente novamente.'
    );
  } catch (err) {
    handleMaybeQuotaError(err);
    throw err;
  }
}

export async function updateOnlineMemberCharacterName(
  roomId: string,
  uid: string,
  displayName: string,
  characterName: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'rooms', roomId, 'members', uid), {
      displayName: (displayName || 'Jogador').trim().slice(0, 60) || 'Jogador',
      characterName: (characterName || 'Personagem').trim().slice(0, 60) || 'Personagem',
    });
  } catch {
    // ignore transient update failures
  }
}

export async function updateOnlineRoomSettings(
  roomId: string,
  patch: {
    locked?: boolean;
    visibility?: 'public' | 'private';
    maxMembers?: number;
    mode?: 'economy' | 'max';
    name?: string;
    campaignLabel?: string;
  }
): Promise<void> {
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (typeof patch.locked === 'boolean') clean.locked = patch.locked;
  if (patch.visibility === 'public' || patch.visibility === 'private') {
    clean.visibility = patch.visibility;
  }
  if (typeof patch.maxMembers === 'number') {
    clean.maxMembers = Math.max(1, Math.min(30, Math.round(patch.maxMembers)));
  }
  if (patch.mode === 'economy' || patch.mode === 'max') clean.mode = patch.mode;
  if (typeof patch.name === 'string' && patch.name.trim()) {
    clean.name = patch.name.trim().slice(0, 60);
  }
  if (typeof patch.campaignLabel === 'string') {
    clean.campaignLabel = patch.campaignLabel.trim().slice(0, 60);
  }
  await updateDoc(doc(db, 'rooms', roomId), clean);
}

export async function renewOnlineRoomInviteExpiry(
  roomId: string,
  ttlMinutes = 120
): Promise<Timestamp> {
  const nextExp = Timestamp.fromMillis(Date.now() + Math.max(5, ttlMinutes) * 60 * 1000);
  await updateDoc(doc(db, 'rooms', roomId), {
    inviteExpiresAt: nextExp,
    updatedAt: serverTimestamp(),
  });
  return nextExp;
}

export async function setOnlineMemberModeration(
  roomId: string,
  targetUid: string,
  action: 'mute' | 'unmute' | 'kick' | 'temp_ban' | 'restore'
): Promise<void> {
  const ref = doc(db, 'rooms', roomId, 'members', targetUid);
  if (action === 'mute') {
    await updateDoc(ref, { muted: true });
  } else if (action === 'unmute') {
    await updateDoc(ref, { muted: false });
  } else if (action === 'kick') {
    await updateDoc(ref, { status: 'kicked' });
  } else if (action === 'temp_ban') {
    await updateDoc(ref, {
      status: 'kicked',
      bannedUntil: Timestamp.fromMillis(Date.now() + 60 * 60 * 1000),
    });
  } else {
    await updateDoc(ref, { status: 'active', bannedUntil: null });
  }
}

export async function measureOnlineLatencyMs(roomId: string): Promise<number | null> {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  try {
    await getDoc(doc(db, 'rooms', roomId));
    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const rtt = Math.max(1, Math.round(t1 - t0));
    const uid = auth.currentUser?.uid;
    if (uid) {
      void updateDoc(doc(db, 'rooms', roomId, 'members', uid), { pingMs: rtt }).catch(() => {});
    }
    return rtt;
  } catch {
    return null;
  }
}

export async function kickOnlineMember(roomId: string, targetUid: string): Promise<void> {
  await setOnlineMemberModeration(roomId, targetUid, 'kick');
}

export async function leaveOnlineRoom(roomId: string, uid: string): Promise<void> {
  await flushOnlineUsageNow(roomId);
  roomMediaCaches.delete(roomId);
  roomServerOffsetMs.delete(roomId);
  try {
    await deleteDoc(doc(db, 'rooms', roomId, 'members', uid));
  } catch {
    // ignore cleanup error
  }
}

export async function closeOnlineRoom(roomId: string): Promise<void> {
  await flushOnlineUsageNow(roomId);
  try {
    await cleanupOnlineRoomMedia(roomId);
  } catch {
    // ignore media cleanup error
  }
  try {
    await updateDoc(doc(db, 'rooms', roomId), {
      active: false,
      locked: true,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // ignore cleanup error
  }
}

export async function updateOnlineRoomMemberCount(
  roomId: string,
  activeCount: number,
  maxMembers: number
): Promise<void> {
  try {
    const clamped = Math.max(0, Math.min(maxMembers, activeCount));
    await updateDoc(doc(db, 'rooms', roomId), {
      memberCount: clamped,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // ignore transient failures
  }
}

async function sendOnlinePacketInternal(params: {
  roomId: string;
  fromUid: string;
  toUid: string;
  fromSessionId: string;
  toSessionId?: string;
  msg: P2PMessage;
}): Promise<boolean> {
  if (!auth.currentUser || auth.currentUser.uid !== params.fromUid) return false;
  let prepared = await prepareMessageForPacket(
    {
      roomId: params.roomId,
      fromUid: params.fromUid,
      toUid: params.toUid || '*',
    },
    params.msg
  );
  if (!prepared) return false;

  // Refresh sentAt right before network commit & normalize to server time if calibrated
  const nowMs = Date.now();
  const offset = roomServerOffsetMs.get(params.roomId);
  const serverNow = typeof offset === 'number' ? nowMs - offset : undefined;
  if (prepared.type === 'musga:sync_state') {
    prepared = {
      ...prepared,
      state: {
        ...prepared.state,
        sentAt: nowMs,
      },
    };
  }

  const envelope: OnlinePacketEnvelope = {
    __ykp: 1,
    fs: params.fromSessionId,
    ts: params.toSessionId || '*',
    ...(typeof serverNow === 'number' ? { st: Math.round(serverNow) } : {}),
    m: prepared,
  };
  const payload = JSON.stringify(envelope);
  if (utf8ByteLength(payload) > 8192) return false;

  const packetId = makePacketId();
  const expiresAt = Timestamp.fromMillis(nowMs + EPHEMERAL_TTL_MS);
  const packetRef = doc(db, 'rooms', params.roomId, 'packets', packetId);

  try {
    await setDoc(packetRef, {
      id: packetId,
      fromUid: params.fromUid,
      toUid: params.toUid || '*',
      kind: packetKindForMessage(prepared),
      payload,
      createdAt: serverTimestamp(),
      expiresAt,
    });
    trackOnlineUsage({
      roomId: params.roomId,
      packets: 1,
      writes: 1,
      mediaBytes: utf8ByteLength(payload),
    });
    return true;
  } catch (err) {
    handleMaybeQuotaError(err);
    if (import.meta.env.DEV) {
      console.warn('Online packet send skipped:', formatFriendlyFirebaseError(err));
    }
    return false;
  }
}

export function sendOnlinePacket(params: {
  roomId: string;
  fromUid: string;
  toUid: string;
  fromSessionId: string;
  toSessionId?: string;
  msg: P2PMessage;
  lane?: OnlinePacketLane;
}): Promise<boolean> {
  const lane = laneForMessage(params.msg, params.lane);
  const queueKey = `${params.roomId}:${params.fromUid}:${lane}`;
  const prev = sendQueues.get(queueKey) ?? Promise.resolve(true);
  const next = prev
    .catch(() => true)
    .then(() => sendOnlinePacketInternal(params));
  sendQueues.set(queueKey, next);
  return next;
}

export function sendOnlineBroadcastPacket(params: {
  roomId: string;
  fromUid: string;
  fromSessionId: string;
  msg: P2PMessage;
  lane?: OnlinePacketLane;
}): Promise<boolean> {
  return sendOnlinePacket({
    roomId: params.roomId,
    fromUid: params.fromUid,
    toUid: '*',
    fromSessionId: params.fromSessionId,
    toSessionId: '*',
    msg: params.msg,
    lane: params.lane,
  });
}

export function createOnlinePeerLink(params: {
  roomId: string;
  myUid: string;
  targetUid: string;
  mySessionId: string;
  targetSessionId?: string;
  linkId: string;
  onError?: (reason: string) => void;
}): PeerLink {
  let closed = false;
  return {
    id: params.linkId,
    pc: null as unknown as RTCPeerConnection,
    channel: null,
    sessionId: params.targetSessionId || params.linkId,
    close: () => {
      closed = true;
    },
    send: (msg: P2PMessage) => {
      if (closed) return false;
      void sendOnlinePacket({
        roomId: params.roomId,
        fromUid: params.myUid,
        toUid: params.targetUid,
        fromSessionId: params.mySessionId,
        toSessionId: params.targetSessionId,
        msg,
      }).then((ok) => {
        if (!ok && !closed) {
          if (
            msg.type === 'mesa:msg_send' ||
            msg.type === 'mesa:group_send' ||
            msg.type === 'mesa:channel_post' ||
            msg.type === 'mesa:meta_general_post' ||
            msg.type === 'msg:text' ||
            msg.type === 'musga:track_data' ||
            msg.type === 'musga:sfx'
          ) {
            params.onError?.(
              'Falha ao enviar mídia/mensagem na Mesa Online. Tente novamente.'
            );
          }
        }
      });
      return true;
    },
  };
}

function parsePacketEnvelope(raw: string): OnlinePacketEnvelope | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (
      parsed &&
      typeof parsed === 'object' &&
      (parsed as Partial<OnlinePacketEnvelope>).__ykp === 1 &&
      (parsed as Partial<OnlinePacketEnvelope>).m
    ) {
      return parsed as OnlinePacketEnvelope;
    }
  } catch {
    // ignore invalid packet payload
  }
  return null;
}

export function subscribeOnlinePackets(params: {
  roomId: string;
  myUid: string;
  mySessionId: string;
  onPacket: (senderUid: string, senderSessionId: string, msg: P2PMessage) => void;
  onError?: (reason: string) => void;
}): Unsubscribe {
  const seenIds = new Set<string>();
  const localStartedAtMs = Date.now();
  let active = true;
  let musgaReceiveQueue: Promise<void> = Promise.resolve();
  let mediaReceiveQueue: Promise<void> = Promise.resolve();

  const q = query(
    collection(db, 'rooms', params.roomId, 'packets'),
    orderBy('createdAt', 'desc'),
    limit(40)
  );

  const unsub = onSnapshot(
    q,
    (snap) => {
      const nowMs = Date.now();
      const additions: {
        docId: string;
        data: OnlinePacketDoc;
        hasPendingWrites: boolean;
      }[] = [];

      snap.docChanges().forEach((change) => {
        if (change.type !== 'added' && change.type !== 'modified') return;
        const data = change.doc.data() as OnlinePacketDoc;
        // Calibrate local clock vs Firestore server clock from any confirmed server timestamp
        if (
          !change.doc.metadata.hasPendingWrites &&
          data?.createdAt &&
          typeof data.createdAt.toMillis === 'function'
        ) {
          roomServerOffsetMs.set(params.roomId, nowMs - data.createdAt.toMillis());
        }
        if (change.type !== 'added') return;
        if (seenIds.has(change.doc.id)) return;
        seenIds.add(change.doc.id);
        additions.push({
          docId: change.doc.id,
          data,
          hasPendingWrites: change.doc.metadata.hasPendingWrites,
        });
      });

      additions.reverse();

      additions.forEach(({ docId, data, hasPendingWrites }) => {
        if (!data) return;
        if (data.toUid !== '*' && data.toUid !== params.myUid) return;
        const env = parsePacketEnvelope(data.payload);
        if (!env || !env.m) return;
        if (env.fs && env.fs === params.mySessionId) return;
        if (env.ts && env.ts !== '*' && env.ts !== params.mySessionId) return;

        // Packets addressed directly to this exact sessionId (e.g. host:welcome) are never stale
        const isDirectToThisSession = Boolean(env.ts && env.ts === params.mySessionId);
        const isHandshake =
          env.m.type === 'hello' ||
          env.m.type === 'host:welcome' ||
          env.m.type === 'host:request_resync';
        const serverCreatedMs =
          data.createdAt && typeof data.createdAt.toMillis === 'function'
            ? data.createdAt.toMillis()
            : undefined;
        if (
          !isDirectToThisSession &&
          !isHandshake &&
          typeof serverCreatedMs === 'number'
        ) {
          const offset = roomServerOffsetMs.get(params.roomId);
          const serverCutoffMs =
            typeof offset === 'number'
              ? localStartedAtMs - offset - 25_000
              : localStartedAtMs - 120_000;
          if (serverCreatedMs < serverCutoffMs) {
            return;
          }
        }

        const deliver = (msgToDeliver: P2PMessage) => {
          if (!active) return;
          let finalMsg = msgToDeliver;
          if (finalMsg.type === 'musga:sync_state') {
            const clientOffset = roomServerOffsetMs.get(params.roomId);
            const serverOrigin =
              typeof env.st === 'number'
                ? env.st
                : !hasPendingWrites && typeof serverCreatedMs === 'number'
                ? serverCreatedMs
                : undefined;
            if (typeof serverOrigin === 'number' && typeof clientOffset === 'number') {
              finalMsg = {
                ...finalMsg,
                state: {
                  ...finalMsg.state,
                  sentAt: serverOrigin + clientOffset,
                },
              };
            } else if (finalMsg.state.sentAt > Date.now()) {
              finalMsg = {
                ...finalMsg,
                state: {
                  ...finalMsg.state,
                  sentAt: Date.now(),
                },
              };
            }
          }
          params.onPacket(data.fromUid, env.fs || data.fromUid, finalMsg);

          if (env.ts && env.ts === params.mySessionId && data.toUid === params.myUid) {
            void deleteDoc(doc(db, 'rooms', params.roomId, 'packets', docId)).catch(
              () => {}
            );
          }
        };

        const isMusga =
          env.m.type === 'musga:track_data' ||
          env.m.type === 'musga:sync_state' ||
          env.m.type === 'musga:sfx' ||
          env.m.type === 'musga:stop';

        if (isMusga) {
          musgaReceiveQueue = musgaReceiveQueue
            .catch(() => {})
            .then(async () => {
              if (!active) return;
              const restored = packetNeedsMediaRestore(env.m)
                ? await restorePacketMessage(params.roomId, env.m)
                : env.m;
              if (!restored) return;
              deliver(restored);
            });
        } else if (
          (env.m.type === 'hello' || env.m.type === 'player:sync_character') &&
          packetNeedsMediaRestore(env.m)
        ) {
          // Deliver handshake/sheet immediately so connection status updates instantly,
          // then fetch portrait chunks in the background without blocking the Mesa.
          const immediateMsg: P2PMessage = {
            ...env.m,
            character: {
              ...env.m.character,
              portraitImage: isMediaToken(env.m.character.portraitImage)
                ? ''
                : env.m.character.portraitImage,
              extra: {
                ...env.m.character.extra,
                portrait: isMediaToken(env.m.character.extra?.portrait)
                  ? ''
                  : env.m.character.extra?.portrait || '',
              },
            },
          };
          deliver(immediateMsg);
          const bgMsg = env.m;
          void restorePacketMessage(params.roomId, bgMsg).then((restored) => {
            if (!active || !restored) return;
            if (restored.type === 'hello' || restored.type === 'player:sync_character') {
              params.onPacket(data.fromUid, env.fs || data.fromUid, {
                type: 'player:sync_character',
                character: restored.character,
              });
            }
          });
        } else if (packetNeedsMediaRestore(env.m)) {
          mediaReceiveQueue = mediaReceiveQueue
            .catch(() => {})
            .then(async () => {
              if (!active) return;
              const restored = await restorePacketMessage(params.roomId, env.m);
              if (!restored) return;
              deliver(restored);
            });
        } else {
          // Fast non-media control packets (rolls, ack, manifest, sheet) deliver immediately
          deliver(env.m);
        }
      });
    },
    (err) => {
      params.onError?.(formatFriendlyFirebaseError(err));
    }
  );

  return () => {
    active = false;
    unsub();
  };
}

export function subscribeOnlineMembers(params: {
  roomId: string;
  onMembers: (members: OnlineMemberDoc[]) => void;
  onError?: (reason: string) => void;
}): Unsubscribe {
  const q = query(collection(db, 'rooms', params.roomId, 'members'), limit(30));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as OnlineMemberDoc);
      params.onMembers(list);
    },
    (err) => {
      params.onError?.(formatFriendlyFirebaseError(err));
    }
  );
}

export function subscribeOnlineRoomMeta(params: {
  roomId: string;
  onRoom: (room: OnlineRoomDoc | null) => void;
  onError?: (reason: string) => void;
}): Unsubscribe {
  return onSnapshot(
    doc(db, 'rooms', params.roomId),
    (snap) => {
      if (!snap.exists()) {
        params.onRoom(null);
        return;
      }
      params.onRoom(snap.data() as OnlineRoomDoc);
    },
    (err) => {
      params.onError?.(formatFriendlyFirebaseError(err));
    }
  );
}
