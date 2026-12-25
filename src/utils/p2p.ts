import type { P2PMessage } from '../types';

const SIGNAL_PREFIX = 'YK1:';
const SIGNAL_PREFIX_V2 = 'YK2:';
const SIGNAL_PREFIX_V3 = 'YK3:';
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const BC_CHANNEL_NAME = 'yuki-p2p-v1';
const BC_DISCOVERY_CHANNEL = 'yuki-lan-discovery-v1';
const MAX_CHUNK_LEN = 16000;
const MAX_CHUNKS = 600; // ~9.6 MB JSON capacity (supports 4 MB GIF base64 payloads)
const RTC_BUFFER_HIGH_WATER = 256 * 1024;
const RTC_BUFFER_LOW_WATER = 64 * 1024;

const RTC_CONFIG: RTCConfiguration = {
  iceCandidatePoolSize: 4,
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ],
};

interface SignalPayload {
  t: RTCSdpType;
  s: string;
  k?: string;
}

interface ChunkEnvelope {
  __yk: 1;
  id: string;
  i: number;
  n: number;
  d: string;
}

type BroadcastEnvelope =
  | { kind: 'bc:open'; from: string; to: string }
  | { kind: 'bc:ack'; from: string; to: string }
  | { kind: 'bc:msg'; from: string; to: string; data: string }
  | { kind: 'bc:close'; from: string; to: string };

export interface LocalLanRoomInfo {
  roomId: string;
  hostSessionId: string;
  roomName: string;
  hostName: string;
  playerCount: number;
  lastSeenAt: number;
}

type LanDiscoveryEnvelope =
  | {
      kind: 'lan:announce';
      roomId: string;
      hostSessionId: string;
      roomName: string;
      hostName: string;
      playerCount: number;
    }
  | { kind: 'lan:close'; roomId: string; hostSessionId: string }
  | { kind: 'lan:probe' }
  | {
      kind: 'lan:join';
      roomId: string;
      hostSessionId: string;
      clientLinkSessionId: string;
    }
  | {
      kind: 'lan:accepted';
      roomId: string;
      toClientLinkSessionId: string;
      hostLinkSessionId: string;
    };

function makeSessionId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID().replace(/-/g, '').slice(0, 12);
    }
  } catch {
    // fallback below
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function openBroadcastChannel(name = BC_CHANNEL_NAME): BroadcastChannel | null {
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      return new BroadcastChannel(name);
    }
  } catch {
    // BroadcastChannel unavailable or blocked
  }
  return null;
}

function toBase32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return out;
}

function fromBase32(str: string): Uint8Array {
  const clean = str.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

/* ---------- Ultra-Compact Binary WebRTC DataChannel Codec (YK3) ---------- */

function parseIPv4(addr: string): number[] | null {
  const m = addr.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return null;
  const parts = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
  if (parts.some((n) => n < 0 || n > 255)) return null;
  return parts;
}

function parseIPv6(addr: string): number[] | null {
  if (!addr.includes(':')) return null;
  const halves = addr.split('::');
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - (left.length + right.length);
  if (halves.length === 1 && left.length !== 8) return null;
  if (halves.length === 2 && missing < 0) return null;
  const groups =
    halves.length === 2
      ? [...left, ...Array<string>(missing).fill('0'), ...right]
      : left;
  if (groups.length !== 8) return null;
  const bytes: number[] = [];
  for (const g of groups) {
    if (!/^[0-9a-fA-F]{1,4}$/.test(g)) return null;
    const val = parseInt(g, 16);
    bytes.push((val >> 8) & 0xff, val & 0xff);
  }
  return bytes;
}

function formatIPv6(bytes: Uint8Array, offset: number): string {
  const groups: string[] = [];
  for (let i = 0; i < 8; i++) {
    const val = (bytes[offset + i * 2] << 8) | bytes[offset + i * 2 + 1];
    groups.push(val.toString(16));
  }
  return groups.join(':');
}

function isUsefulCandidateAddr(addr: string): boolean {
  const lower = addr.toLowerCase();
  if (lower === '127.0.0.1' || lower === '0.0.0.0' || lower === '::1' || lower === '::') {
    return false;
  }
  if (lower.startsWith('fe80:')) return false; // link-local IPv6
  if (lower.startsWith('169.254.')) return false; // APIPA IPv4
  return true;
}

interface CompactCandidate {
  addr: string;
  port: number;
  typ: 'host' | 'srflx';
}

function packCompactSdp(
  desc: RTCSessionDescriptionInit,
  sessionId?: string
): Uint8Array | null {
  const sdp = desc.sdp || '';
  if (!sdp || (desc.type !== 'offer' && desc.type !== 'answer')) return null;
  // DataChannel-only check: must have application media and no audio/video
  if (!/\nm=application\s/i.test(`\n${sdp}`)) return null;
  if (/\nm=(audio|video)\s/i.test(`\n${sdp}`)) return null;

  const ufrag = sdp.match(/(?:^|\r?\n)a=ice-ufrag:([^\r\n]+)/i)?.[1]?.trim();
  const pwd = sdp.match(/(?:^|\r?\n)a=ice-pwd:([^\r\n]+)/i)?.[1]?.trim();
  const fpHex = sdp.match(/(?:^|\r?\n)a=fingerprint:sha-256\s+([0-9a-fA-F:]+)/i)?.[1]?.trim();
  const setupStr = (
    sdp.match(/(?:^|\r?\n)a=setup:(actpass|active|passive)/i)?.[1] || 'actpass'
  ).toLowerCase();
  const mid = sdp.match(/(?:^|\r?\n)a=mid:([^\r\n]+)/i)?.[1]?.trim() || '0';

  if (!ufrag || !pwd || !fpHex || mid !== '0') return null;
  if (ufrag.length > 255 || pwd.length > 255) return null;

  const fpParts = fpHex.split(':');
  if (fpParts.length !== 32) return null;
  const fpBytes = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    const b = parseInt(fpParts[i], 16);
    if (!Number.isFinite(b) || b < 0 || b > 255) return null;
    fpBytes[i] = b;
  }

  // Extract unique UDP host / srflx candidates
  const candRegex =
    /(?:^|\r?\n)a=candidate:\S+\s+1\s+udp\s+\d+\s+(\S+)\s+(\d+)\s+typ\s+(host|srflx)\b/gi;
  const v4Host: CompactCandidate[] = [];
  const v4Srflx: CompactCandidate[] = [];
  const mdnsHost: CompactCandidate[] = [];
  const v6Cands: CompactCandidate[] = [];
  const seen = new Set<string>();

  let m: RegExpExecArray | null;
  while ((m = candRegex.exec(sdp)) !== null) {
    const addr = m[1];
    const port = Number(m[2]);
    const typ = m[3].toLowerCase() as 'host' | 'srflx';
    if (!port || port < 1 || port > 65535 || !isUsefulCandidateAddr(addr)) continue;
    const dedupKey = `${typ}:${addr.toLowerCase()}:${port}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);

    if (parseIPv4(addr)) {
      if (typ === 'host') v4Host.push({ addr, port, typ });
      else v4Srflx.push({ addr, port, typ });
    } else if (parseIPv6(addr)) {
      v6Cands.push({ addr, port, typ });
    } else if (addr.toLowerCase().endsWith('.local') && typ === 'host' && addr.length <= 120) {
      mdnsHost.push({ addr, port, typ });
    }
  }

  const picked: CompactCandidate[] = [
    ...v4Host.slice(0, 2),
    ...v4Srflx.slice(0, 2),
    ...(v4Host.length === 0 ? mdnsHost.slice(0, 1) : []),
    ...v6Cands.slice(0, 1),
  ].slice(0, 5);

  const enc = new TextEncoder();
  const out: number[] = [];

  // Header byte: bit0=isAnswer, bits1-2=setup, bit3=hasSessionId, bit4=hexSessionId
  const setupCode = setupStr === 'active' ? 1 : setupStr === 'passive' ? 2 : 0;
  const isHexSid = Boolean(sessionId && /^[0-9a-f]{12}$/i.test(sessionId));
  const hasSid = Boolean(sessionId && sessionId.length > 0 && sessionId.length <= 64);
  const header =
    (desc.type === 'answer' ? 1 : 0) |
    (setupCode << 1) |
    (hasSid ? 1 << 3 : 0) |
    (isHexSid ? 1 << 4 : 0);
  out.push(header);

  // Version byte = 1
  out.push(1);

  if (hasSid && sessionId) {
    if (isHexSid) {
      for (let i = 0; i < 12; i += 2) {
        out.push(parseInt(sessionId.slice(i, i + 2), 16));
      }
    } else {
      const sidBytes = enc.encode(sessionId);
      out.push(sidBytes.length, ...sidBytes);
    }
  }

  const ufragBytes = enc.encode(ufrag);
  const pwdBytes = enc.encode(pwd);
  out.push(ufragBytes.length, ...ufragBytes);
  out.push(pwdBytes.length, ...pwdBytes);
  for (let i = 0; i < 32; i++) out.push(fpBytes[i]);

  out.push(picked.length);
  for (const c of picked) {
    const isSrflx = c.typ === 'srflx';
    const v4 = parseIPv4(c.addr);
    if (v4) {
      out.push(isSrflx ? 0x02 : 0x01, ...v4, (c.port >> 8) & 0xff, c.port & 0xff);
      continue;
    }
    const v6 = parseIPv6(c.addr);
    if (v6) {
      out.push(isSrflx ? 0x12 : 0x11, ...v6, (c.port >> 8) & 0xff, c.port & 0xff);
      continue;
    }
    const hostBytes = enc.encode(c.addr);
    out.push(
      isSrflx ? 0x22 : 0x21,
      hostBytes.length,
      ...hostBytes,
      (c.port >> 8) & 0xff,
      c.port & 0xff
    );
  }

  return new Uint8Array(out);
}

function unpackCompactSdp(bytes: Uint8Array): {
  desc: RTCSessionDescriptionInit;
  sessionId?: string;
} {
  const dec = new TextDecoder();
  let off = 0;
  const need = (n: number) => {
    if (off + n > bytes.length) {
      throw new Error('Código de conexão truncado.');
    }
  };

  need(2);
  const header = bytes[off++];
  const version = bytes[off++];
  if (version !== 1) throw new Error('Versão de código não suportada.');

  const isAnswer = (header & 1) === 1;
  const setupCode = (header >> 1) & 3;
  const hasSid = (header & (1 << 3)) !== 0;
  const isHexSid = (header & (1 << 4)) !== 0;
  const setupStr =
    setupCode === 1 ? 'active' : setupCode === 2 ? 'passive' : 'actpass';

  let sessionId: string | undefined;
  if (hasSid) {
    if (isHexSid) {
      need(6);
      let hex = '';
      for (let i = 0; i < 6; i++) {
        hex += bytes[off++].toString(16).padStart(2, '0');
      }
      sessionId = hex;
    } else {
      need(1);
      const len = bytes[off++];
      need(len);
      sessionId = dec.decode(bytes.slice(off, off + len));
      off += len;
    }
  }

  need(1);
  const ufragLen = bytes[off++];
  need(ufragLen);
  const ufrag = dec.decode(bytes.slice(off, off + ufragLen));
  off += ufragLen;

  need(1);
  const pwdLen = bytes[off++];
  need(pwdLen);
  const pwd = dec.decode(bytes.slice(off, off + pwdLen));
  off += pwdLen;

  need(32);
  const fpParts: string[] = [];
  for (let i = 0; i < 32; i++) {
    fpParts.push(bytes[off++].toString(16).toUpperCase().padStart(2, '0'));
  }
  const fpHex = fpParts.join(':');

  need(1);
  const candCount = bytes[off++];
  if (candCount > 16) throw new Error('Candidatos inválidos.');
  const candLines: string[] = [];

  for (let i = 0; i < candCount; i++) {
    need(1);
    const tag = bytes[off++];
    const isSrflx = (tag & 0x0f) === 0x02;
    const family = tag & 0xf0;
    let addr = '';
    if (family === 0x00) {
      need(6);
      addr = `${bytes[off]}.${bytes[off + 1]}.${bytes[off + 2]}.${bytes[off + 3]}`;
      off += 4;
    } else if (family === 0x10) {
      need(18);
      addr = formatIPv6(bytes, off);
      off += 16;
    } else if (family === 0x20) {
      need(1);
      const hostLen = bytes[off++];
      need(hostLen + 2);
      addr = dec.decode(bytes.slice(off, off + hostLen));
      off += hostLen;
    } else {
      throw new Error('Formato de candidato desconhecido.');
    }
    const port = (bytes[off] << 8) | bytes[off + 1];
    off += 2;
    const priority = isSrflx ? 1686052607 - i : 2122260223 - i;
    const typ = isSrflx ? 'srflx' : 'host';
    const rPart = isSrflx ? ' raddr 0.0.0.0 rport 0' : '';
    candLines.push(
      `a=candidate:${i + 1} 1 udp ${priority} ${addr} ${port} typ ${typ}${rPart} generation 0`
    );
  }

  const sdpLines = [
    'v=0',
    'o=- 0 2 IN IP4 127.0.0.1',
    's=-',
    't=0 0',
    'a=group:BUNDLE 0',
    'a=extmap-allow-mixed',
    'a=msid-semantic: WMS',
    'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
    'c=IN IP4 0.0.0.0',
    `a=ice-ufrag:${ufrag}`,
    `a=ice-pwd:${pwd}`,
    'a=ice-options:trickle',
    `a=fingerprint:sha-256 ${fpHex}`,
    `a=setup:${setupStr}`,
    'a=mid:0',
    'a=sctp-port:5000',
    'a=max-message-size:262144',
    ...candLines,
    '',
  ];

  return {
    desc: {
      type: isAnswer ? 'answer' : 'offer',
      sdp: sdpLines.join('\r\n'),
    },
    sessionId,
  };
}

async function deflateBytes(input: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined' || typeof Blob === 'undefined') {
    return null;
  }
  try {
    const copy = new Uint8Array(input.byteLength);
    copy.set(input);
    const stream = new Blob([copy])
      .stream()
      .pipeThrough(new CompressionStream('deflate-raw'));
    const buf = await Promise.race([
      new Response(stream).arrayBuffer(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('deflate timeout')), 1500)
      ),
    ]);
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

async function inflateBytes(input: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined' || typeof Blob === 'undefined') {
    throw new Error('Navegador sem suporte a código compactado (YK2). Atualize o navegador.');
  }
  const copy = new Uint8Array(input.byteLength);
  copy.set(input);
  const stream = new Blob([copy])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'));
  const buf = await Promise.race([
    new Response(stream).arrayBuffer(),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('inflate timeout')), 2000)
    ),
  ]);
  return new Uint8Array(buf);
}

export function encodeSignalPayload(
  desc: RTCSessionDescriptionInit,
  sessionId?: string
): string {
  const payload: SignalPayload = { t: desc.type, s: desc.sdp || '' };
  if (sessionId) payload.k = sessionId;
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return SIGNAL_PREFIX + btoa(binary);
}

export async function encodeSignalPayloadCompact(
  desc: RTCSessionDescriptionInit,
  sessionId?: string
): Promise<string> {
  // Primary: YK3 ultra-compact binary DataChannel descriptor in Base32 (QR Alphanumeric ~140 chars!)
  try {
    const packed = packCompactSdp(desc, sessionId);
    if (packed && packed.length > 0) {
      return SIGNAL_PREFIX_V3 + toBase32(packed);
    }
  } catch {
    // Fallback to YK2 below
  }

  const payload: SignalPayload = { t: desc.type, s: desc.sdp || '' };
  if (sessionId) payload.k = sessionId;
  const json = JSON.stringify(payload);
  const rawBytes = new TextEncoder().encode(json);
  const compressed = await deflateBytes(rawBytes);
  if (compressed && compressed.length < rawBytes.length) {
    // YK2 uses uppercase Base32 (A-Z2-7) so the entire QR encodes in Alphanumeric mode
    return SIGNAL_PREFIX_V2 + toBase32(compressed);
  }
  return encodeSignalPayload(desc, sessionId);
}

export async function decodeSignalPayload(
  raw: string
): Promise<{ desc: RTCSessionDescriptionInit; sessionId?: string }> {
  const trimmed = raw.trim();
  const idxV3 = trimmed.indexOf(SIGNAL_PREFIX_V3);
  const idxV2 = trimmed.indexOf(SIGNAL_PREFIX_V2);
  const idxV1 = trimmed.indexOf(SIGNAL_PREFIX);

  if (
    idxV3 !== -1 &&
    (idxV2 === -1 || idxV3 <= idxV2) &&
    (idxV1 === -1 || idxV3 <= idxV1)
  ) {
    const afterPrefix = trimmed.slice(idxV3 + SIGNAL_PREFIX_V3.length);
    const match = afterPrefix.match(/^[A-Za-z2-7=\s]+/);
    if (!match) {
      throw new Error('Código inválido. Verifique se copiou ou leu o QR completo.');
    }
    try {
      const bytes = fromBase32(match[0]);
      return unpackCompactSdp(bytes);
    } catch {
      throw new Error('Não foi possível ler o código de conexão. Tente ler o QR novamente.');
    }
  }

  let parsed: Partial<SignalPayload>;

  if (idxV2 !== -1 && (idxV1 === -1 || idxV2 <= idxV1)) {
    const afterPrefix = trimmed.slice(idxV2 + SIGNAL_PREFIX_V2.length);
    const match = afterPrefix.match(/^[A-Za-z2-7=\s]+/);
    if (!match) {
      throw new Error('Código inválido. Verifique se copiou ou leu o QR completo.');
    }
    try {
      const compressed = fromBase32(match[0]);
      const inflated = await inflateBytes(compressed);
      const json = new TextDecoder().decode(inflated);
      parsed = JSON.parse(json) as Partial<SignalPayload>;
    } catch {
      throw new Error('Não foi possível ler o código de conexão. Tente ler o QR novamente.');
    }
  } else if (idxV1 !== -1) {
    const afterPrefix = trimmed.slice(idxV1 + SIGNAL_PREFIX.length);
    const match = afterPrefix.match(/^[A-Za-z0-9+/=\s]+/);
    if (!match) {
      throw new Error('Código inválido. Verifique se copiou o código completo.');
    }
    const b64 = match[0].replace(/\s+/g, '');
    try {
      const binary = atob(b64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const json = new TextDecoder().decode(bytes);
      parsed = JSON.parse(json) as Partial<SignalPayload>;
    } catch {
      throw new Error('Não foi possível ler o código. Copie novamente completo.');
    }
  } else {
    throw new Error('Código inválido. Verifique se copiou ou leu o código completo.');
  }

  if (!parsed.t || !parsed.s) {
    throw new Error('Dados de conexão incompletos.');
  }
  return {
    desc: { type: parsed.t, sdp: parsed.s },
    sessionId: typeof parsed.k === 'string' && parsed.k ? parsed.k : undefined,
  };
}

function waitForIceGathering(pc: RTCPeerConnection, timeoutMs = 5000): Promise<void> {
  if (pc.iceGatheringState === 'complete') {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let settled = false;
    let hasHost = false;
    let hasSrflx = false;
    let earlyTimer: ReturnType<typeof setTimeout> | null = null;
    const finish = () => {
      if (settled) return;
      settled = true;
      pc.removeEventListener('icegatheringstatechange', onState);
      pc.removeEventListener('icecandidate', onCandidate);
      clearTimeout(timer);
      if (earlyTimer) clearTimeout(earlyTimer);
      resolve();
    };
    const scheduleFinish = (delayMs: number) => {
      if (earlyTimer) clearTimeout(earlyTimer);
      earlyTimer = setTimeout(finish, delayMs);
    };
    const onState = () => {
      if (pc.iceGatheringState === 'complete') finish();
    };
    const onCandidate = (ev: RTCPeerConnectionIceEvent) => {
      if (!ev.candidate) {
        finish();
        return;
      }
      const c = ev.candidate.candidate;
      if (c.includes('typ host')) hasHost = true;
      if (c.includes('typ srflx')) hasSrflx = true;
      if (hasHost && hasSrflx) {
        scheduleFinish(850);
      } else if (hasHost && !earlyTimer) {
        scheduleFinish(2400);
      }
    };
    const timer = setTimeout(finish, timeoutMs);
    pc.addEventListener('icegatheringstatechange', onState);
    pc.addEventListener('icecandidate', onCandidate);
  });
}

function createChunkCodec(onMessage: (msg: P2PMessage) => void) {
  const buffers = new Map<string, { parts: string[]; count: number; total: number }>();

  const encode = (msg: P2PMessage): string[] => {
    const json = JSON.stringify(msg);
    if (json.length <= MAX_CHUNK_LEN) {
      return [json];
    }
    const id = makeSessionId();
    const total = Math.ceil(json.length / MAX_CHUNK_LEN);
    const out: string[] = [];
    for (let i = 0; i < total; i++) {
      const env: ChunkEnvelope = {
        __yk: 1,
        id,
        i,
        n: total,
        d: json.slice(i * MAX_CHUNK_LEN, (i + 1) * MAX_CHUNK_LEN),
      };
      out.push(JSON.stringify(env));
    }
    return out;
  };

  const receive = (raw: string) => {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (
        parsed &&
        typeof parsed === 'object' &&
        (parsed as Partial<ChunkEnvelope>).__yk === 1
      ) {
        const env = parsed as ChunkEnvelope;
        if (
          typeof env.id !== 'string' ||
          typeof env.i !== 'number' ||
          typeof env.n !== 'number' ||
          typeof env.d !== 'string' ||
          env.n <= 0 ||
          env.n > MAX_CHUNKS ||
          env.i < 0 ||
          env.i >= env.n
        ) {
          return;
        }
        let buf = buffers.get(env.id);
        if (!buf) {
          buf = { parts: new Array<string>(env.n), count: 0, total: env.n };
          buffers.set(env.id, buf);
        }
        if (buf.parts[env.i] === undefined) {
          buf.parts[env.i] = env.d;
          buf.count += 1;
        }
        if (buf.count === buf.total) {
          buffers.delete(env.id);
          const full = JSON.parse(buf.parts.join('')) as P2PMessage;
          onMessage(full);
        }
        return;
      }
      onMessage(parsed as P2PMessage);
    } catch {
      // ignore malformed message
    }
  };

  const clear = () => buffers.clear();

  return { encode, receive, clear };
}

export interface PeerLink {
  id: string;
  pc: RTCPeerConnection;
  channel: RTCDataChannel | null;
  sessionId: string;
  close: () => void;
  send: (msg: P2PMessage) => boolean;
  /** Internal hook used by acceptHostAnswer for same-browser pairing */
  _connectBroadcast?: (remoteSessionId: string) => void;
}

export interface PeerLinkCallbacks {
  onOpen: () => void;
  onClose: () => void;
  onMessage: (msg: P2PMessage) => void;
  onError?: (reason: string) => void;
}

function setupDualTransportLink(
  id: string,
  role: 'host' | 'client',
  callbacks: PeerLinkCallbacks,
  initialRemoteSessionId?: string
): { link: PeerLink; cleanupPcClose: () => void } {
  const pc = new RTCPeerConnection(RTC_CONFIG);
  const localSessionId = makeSessionId();
  const bc = openBroadcastChannel();
  const codec = createChunkCodec(callbacks.onMessage);

  let remoteSessionId: string | undefined = initialRemoteSessionId;
  let transport: 'rtc' | 'bc' | null = null;
  let opened = false;
  let closed = false;
  let suppressPcEvents = false;
  let bcRetryTimer: ReturnType<typeof setTimeout> | null = null;
  let sendQueue: Promise<void> = Promise.resolve();
  let queuedChunkCount = 0;

  const fireOpen = (via: 'rtc' | 'bc') => {
    if (closed) return;
    if (transport && transport !== via) return;
    transport = via;
    if (opened) return;
    opened = true;
    if (bcRetryTimer) {
      clearTimeout(bcRetryTimer);
      bcRetryTimer = null;
    }
    if (via === 'bc') {
      // Same-browser link won; close unused RTCPeerConnection quietly
      suppressPcEvents = true;
      try {
        link.channel?.close();
      } catch {
        // ignore
      }
      try {
        pc.close();
      } catch {
        // ignore
      }
    }
    callbacks.onOpen();
  };

  const fireClose = () => {
    if (closed) return;
    closed = true;
    if (bcRetryTimer) {
      clearTimeout(bcRetryTimer);
      bcRetryTimer = null;
    }
    codec.clear();
    try {
      bc?.close();
    } catch {
      // ignore
    }
    callbacks.onClose();
  };

  const closePcQuietly = () => {
    suppressPcEvents = true;
    try {
      link.channel?.close();
    } catch {
      // ignore
    }
    try {
      pc.close();
    } catch {
      // ignore
    }
  };

  const attachChannel = (ch: RTCDataChannel) => {
    link.channel = ch;
    try {
      ch.bufferedAmountLowThreshold = RTC_BUFFER_LOW_WATER;
    } catch {
      // ignore if unsupported
    }
    ch.onopen = () => fireOpen('rtc');
    ch.onclose = () => {
      if (suppressPcEvents || transport === 'bc') return;
      fireClose();
    };
    ch.onerror = () => {
      if (suppressPcEvents || transport === 'bc') return;
      callbacks.onError?.('Erro no canal de dados P2P.');
    };
    ch.onmessage = (ev) => {
      if (suppressPcEvents || transport === 'bc') return;
      codec.receive(String(ev.data));
    };
    if (ch.readyState === 'open') {
      fireOpen('rtc');
    }
  };

  const handlePcState = () => {
    if (closed || suppressPcEvents || transport === 'bc') return;
    if (pc.connectionState === 'failed' || pc.iceConnectionState === 'failed') {
      callbacks.onError?.(
        'Não foi possível conectar direto entre redes diferentes (no mesmo dispositivo funciona via canal local, mas entre aparelhos firewalls ou Wi-Fi isolado bloqueiam P2P direto). Gere um novo código ou use a Mesa Online.'
      );
      closePcQuietly();
      fireClose();
    } else if (pc.connectionState === 'closed') {
      fireClose();
    }
  };

  pc.onconnectionstatechange = handlePcState;
  pc.oniceconnectionstatechange = handlePcState;

  if (bc) {
    bc.onmessage = (ev: MessageEvent<BroadcastEnvelope>) => {
      const msg = ev.data;
      if (!msg || typeof msg !== 'object' || msg.to !== localSessionId || closed) {
        return;
      }
      if (msg.kind === 'bc:open') {
        if (transport === 'rtc') return;
        remoteSessionId = msg.from;
        try {
          bc.postMessage({
            kind: 'bc:ack',
            from: localSessionId,
            to: msg.from,
          } satisfies BroadcastEnvelope);
        } catch {
          return;
        }
        fireOpen('bc');
      } else if (msg.kind === 'bc:ack') {
        if (transport === 'rtc') return;
        if (remoteSessionId && msg.from !== remoteSessionId) return;
        remoteSessionId = msg.from;
        fireOpen('bc');
      } else if (msg.kind === 'bc:msg') {
        if (transport !== 'bc' || msg.from !== remoteSessionId) return;
        codec.receive(msg.data);
      } else if (msg.kind === 'bc:close') {
        if (transport === 'bc' && msg.from === remoteSessionId) {
          fireClose();
        }
      }
    };
  }

  const link: PeerLink = {
    id,
    pc,
    channel: null,
    sessionId: localSessionId,
    close: () => {
      if (transport === 'bc' && bc && remoteSessionId) {
        try {
          bc.postMessage({
            kind: 'bc:close',
            from: localSessionId,
            to: remoteSessionId,
          } satisfies BroadcastEnvelope);
        } catch {
          // ignore
        }
      }
      closePcQuietly();
      if (!closed) {
        closed = true;
        if (bcRetryTimer) {
          clearTimeout(bcRetryTimer);
          bcRetryTimer = null;
        }
        codec.clear();
        try {
          bc?.close();
        } catch {
          // ignore
        }
      }
    },
    send: (msg: P2PMessage) => {
      if (closed || !opened) return false;
      let chunks: string[];
      try {
        chunks = codec.encode(msg);
      } catch {
        return false;
      }
      if (chunks.length > MAX_CHUNKS) return false;

      if (transport === 'bc') {
        if (!bc || !remoteSessionId) return false;
        if (chunks.length <= 32 && queuedChunkCount === 0) {
          try {
            for (const data of chunks) {
              bc.postMessage({
                kind: 'bc:msg',
                from: localSessionId,
                to: remoteSessionId,
                data,
              } satisfies BroadcastEnvelope);
            }
            return true;
          } catch {
            return false;
          }
        }
        const targetRemote = remoteSessionId;
        queuedChunkCount += chunks.length;
        sendQueue = sendQueue
          .then(async () => {
            for (let i = 0; i < chunks.length; i++) {
              if (closed || !bc) break;
              try {
                bc.postMessage({
                  kind: 'bc:msg',
                  from: localSessionId,
                  to: targetRemote,
                  data: chunks[i],
                } satisfies BroadcastEnvelope);
              } catch {
                break;
              }
              if ((i + 1) % 24 === 0) {
                await new Promise((r) => setTimeout(r, 0));
              }
            }
          })
          .finally(() => {
            queuedChunkCount = Math.max(0, queuedChunkCount - chunks.length);
          });
        return true;
      }

      const ch = link.channel;
      if (!ch || ch.readyState !== 'open') return false;
      if (chunks.length <= 8 && queuedChunkCount === 0 && ch.bufferedAmount < RTC_BUFFER_HIGH_WATER) {
        try {
          for (const data of chunks) {
            ch.send(data);
          }
          return true;
        } catch {
          return false;
        }
      }

      queuedChunkCount += chunks.length;
      sendQueue = sendQueue
        .then(async () => {
          const waitForBuffer = () =>
            new Promise<void>((resolve) => {
              if (closed || ch.readyState !== 'open' || ch.bufferedAmount <= RTC_BUFFER_LOW_WATER) {
                resolve();
                return;
              }
              let settled = false;
              const done = () => {
                if (settled) return;
                settled = true;
                ch.removeEventListener('bufferedamountlow', done);
                clearTimeout(timer);
                resolve();
              };
              const timer = setTimeout(done, 120);
              ch.addEventListener('bufferedamountlow', done, { once: true });
            });

          for (let i = 0; i < chunks.length; i++) {
            if (closed || ch.readyState !== 'open') break;
            if (ch.bufferedAmount >= RTC_BUFFER_HIGH_WATER) {
              await waitForBuffer();
              if (closed || ch.readyState !== 'open') break;
            }
            try {
              ch.send(chunks[i]);
            } catch {
              await waitForBuffer();
              if (closed || ch.readyState !== 'open') break;
              try {
                ch.send(chunks[i]);
              } catch {
                break;
              }
            }
            if ((i + 1) % 32 === 0) {
              await new Promise((r) => setTimeout(r, 0));
            }
          }
        })
        .finally(() => {
          queuedChunkCount = Math.max(0, queuedChunkCount - chunks.length);
        });
      return true;
    },
    _connectBroadcast: (targetSessionId: string) => {
      if (closed || !bc || !targetSessionId || transport === 'rtc') return;
      remoteSessionId = targetSessionId;
      const sendOpen = () => {
        if (closed || transport) return;
        try {
          bc.postMessage({
            kind: 'bc:open',
            from: localSessionId,
            to: targetSessionId,
          } satisfies BroadcastEnvelope);
        } catch {
          // ignore
        }
      };
      sendOpen();
      bcRetryTimer = setTimeout(sendOpen, 150);
    },
  };

  if (role === 'host') {
    const channel = pc.createDataChannel('yuki-p2p', { ordered: true });
    attachChannel(channel);
  } else {
    pc.ondatachannel = (ev) => {
      attachChannel(ev.channel);
    };
  }

  return { link, cleanupPcClose: closePcQuietly };
}

export async function createHostOfferLink(
  id: string,
  callbacks: PeerLinkCallbacks
): Promise<{ link: PeerLink; offerCode: string }> {
  const { link } = setupDualTransportLink(id, 'host', callbacks);
  const offer = await link.pc.createOffer();
  await link.pc.setLocalDescription(offer);
  await waitForIceGathering(link.pc);

  if (!link.pc.localDescription) {
    throw new Error('Não foi possível gerar o código da oferta.');
  }

  return {
    link,
    offerCode: await encodeSignalPayloadCompact(link.pc.localDescription, link.sessionId),
  };
}

export async function acceptHostAnswer(
  link: PeerLink,
  answerCode: string
): Promise<void> {
  const { desc: answerDesc, sessionId: remoteSessionId } =
    await decodeSignalPayload(answerCode);
  if (answerDesc.type !== 'answer') {
    throw new Error('Este código não é uma resposta válida.');
  }

  // Trigger instant same-browser pairing when both tabs share the same origin
  if (remoteSessionId && link._connectBroadcast) {
    link._connectBroadcast(remoteSessionId);
  }

  // Give BroadcastChannel a brief head start so same-tab/same-browser pairs skip WebRTC completely
  if (remoteSessionId) {
    await new Promise((r) => setTimeout(r, 80));
  }

  if (link.pc.signalingState === 'closed') {
    return;
  }
  if (
    link.pc.signalingState === 'stable' &&
    link.pc.remoteDescription?.type === 'answer'
  ) {
    return;
  }
  if (link.pc.signalingState !== 'have-local-offer') {
    throw new Error(
      'Este convite não está mais aguardando resposta. Gere um novo código.'
    );
  }
  try {
    await link.pc.setRemoteDescription(answerDesc);
  } catch (err) {
    if ((link.pc.signalingState as RTCSignalingState) === 'closed') {
      return;
    }
    throw err;
  }
}

export async function createClientAnswerLink(
  id: string,
  offerCode: string,
  callbacks: PeerLinkCallbacks
): Promise<{ link: PeerLink; answerCode: string }> {
  const { desc: offerDesc, sessionId: remoteSessionId } =
    await decodeSignalPayload(offerCode);
  if (offerDesc.type !== 'offer') {
    throw new Error('Este código não é um convite válido.');
  }

  const { link } = setupDualTransportLink(
    id,
    'client',
    callbacks,
    remoteSessionId
  );

  await link.pc.setRemoteDescription(offerDesc);
  const answer = await link.pc.createAnswer();
  await link.pc.setLocalDescription(answer);
  await waitForIceGathering(link.pc);

  if (!link.pc.localDescription) {
    throw new Error('Não foi possível gerar o código de resposta.');
  }

  return {
    link,
    answerCode: await encodeSignalPayloadCompact(link.pc.localDescription, link.sessionId),
  };
}

function createBroadcastOnlyLink(
  id: string,
  callbacks: PeerLinkCallbacks,
  initialRemoteSessionId?: string
): {
  link: PeerLink;
  setRemoteSessionId: (remoteId: string) => void;
  fireOpenNow: () => void;
} {
  const localSessionId = makeSessionId();
  const bc = openBroadcastChannel(BC_CHANNEL_NAME);
  const codec = createChunkCodec(callbacks.onMessage);

  let remoteSessionId: string | undefined = initialRemoteSessionId;
  let opened = false;
  let closed = false;
  let sendQueue: Promise<void> = Promise.resolve();
  let queuedChunkCount = 0;

  const fireOpenNow = () => {
    if (closed || opened) return;
    opened = true;
    callbacks.onOpen();
  };

  const cleanup = () => {
    codec.clear();
    if (bc) {
      bc.onmessage = null;
      try {
        bc.close();
      } catch {
        // ignore
      }
    }
  };

  const finalizeClose = (notifyRemote: boolean) => {
    if (closed) return;
    closed = true;
    if (notifyRemote && bc && remoteSessionId) {
      try {
        bc.postMessage({
          kind: 'bc:close',
          from: localSessionId,
          to: remoteSessionId,
        } satisfies BroadcastEnvelope);
      } catch {
        // ignore
      }
    }
    cleanup();
    if (opened) {
      callbacks.onClose();
    }
  };

  if (bc) {
    bc.onmessage = (ev: MessageEvent<unknown>) => {
      if (closed) return;
      const env = ev.data as Partial<BroadcastEnvelope> | null;
      if (!env || typeof env !== 'object' || typeof env.kind !== 'string') return;
      if (env.to !== localSessionId || !env.from) return;

      if (env.kind === 'bc:open') {
        if (remoteSessionId && env.from !== remoteSessionId) return;
        remoteSessionId = env.from;
        try {
          bc.postMessage({
            kind: 'bc:ack',
            from: localSessionId,
            to: env.from,
          } satisfies BroadcastEnvelope);
        } catch {
          // ignore
        }
        fireOpenNow();
        return;
      }

      if (env.kind === 'bc:ack') {
        if (remoteSessionId && env.from !== remoteSessionId) return;
        remoteSessionId = env.from;
        fireOpenNow();
        return;
      }

      if (env.kind === 'bc:msg' && typeof env.data === 'string') {
        if (remoteSessionId && env.from !== remoteSessionId) return;
        if (!opened) fireOpenNow();
        codec.receive(env.data);
        return;
      }

      if (env.kind === 'bc:close') {
        if (remoteSessionId && env.from !== remoteSessionId) return;
        finalizeClose(false);
      }
    };
  }

  const link: PeerLink = {
    id,
    pc: null as unknown as RTCPeerConnection,
    channel: null,
    sessionId: localSessionId,
    close: () => finalizeClose(true),
    send: (msg: P2PMessage) => {
      if (closed || !opened || !bc || !remoteSessionId) return false;
      const chunks = codec.encode(msg);
      if (chunks.length > MAX_CHUNKS) {
        callbacks.onError?.('Arquivo grande demais para envio local (limite ~9 MB).');
        return false;
      }
      const targetRemote = remoteSessionId;
      queuedChunkCount += chunks.length;
      sendQueue = sendQueue
        .then(async () => {
          for (let i = 0; i < chunks.length; i++) {
            if (closed || !bc) break;
            try {
              bc.postMessage({
                kind: 'bc:msg',
                from: localSessionId,
                to: targetRemote,
                data: chunks[i],
              } satisfies BroadcastEnvelope);
            } catch {
              break;
            }
            if ((i + 1) % 24 === 0) {
              await new Promise((r) => setTimeout(r, 0));
            }
          }
        })
        .finally(() => {
          queuedChunkCount = Math.max(0, queuedChunkCount - chunks.length);
        });
      return true;
    },
    _connectBroadcast: (targetSessionId: string) => {
      if (closed || !bc || !targetSessionId) return;
      remoteSessionId = targetSessionId;
      try {
        bc.postMessage({
          kind: 'bc:open',
          from: localSessionId,
          to: targetSessionId,
        } satisfies BroadcastEnvelope);
      } catch {
        // ignore
      }
    },
  };

  return {
    link,
    setRemoteSessionId: (remoteId: string) => {
      remoteSessionId = remoteId;
    },
    fireOpenNow,
  };
}

export function isLocalBroadcastAvailable(): boolean {
  return typeof BroadcastChannel !== 'undefined';
}

export function createLocalLanHost(opts: {
  roomName: string;
  hostName: string;
  getPlayerCount: () => number;
  onPeerJoined: (peerId: string, link: PeerLink, callbacks: PeerLinkCallbacks) => PeerLinkCallbacks;
}): {
  roomId: string;
  update: (patch?: { roomName?: string; hostName?: string }) => void;
  close: () => void;
} {
  const roomId = `LAN-${makeSessionId().slice(0, 6).toUpperCase()}`;
  const hostSessionId = makeSessionId();
  const discovery = openBroadcastChannel(BC_DISCOVERY_CHANNEL);
  let roomName = opts.roomName.trim() || 'Mesa Local';
  let hostName = opts.hostName.trim() || 'Mestre';
  let closed = false;

  const announce = () => {
    if (closed || !discovery) return;
    try {
      discovery.postMessage({
        kind: 'lan:announce',
        roomId,
        hostSessionId,
        roomName,
        hostName,
        playerCount: Math.max(0, opts.getPlayerCount()),
      } satisfies LanDiscoveryEnvelope);
    } catch {
      // ignore
    }
  };

  if (discovery) {
    discovery.onmessage = (ev: MessageEvent<unknown>) => {
      if (closed) return;
      const env = ev.data as Partial<LanDiscoveryEnvelope> | null;
      if (!env || typeof env !== 'object' || typeof env.kind !== 'string') return;

      if (env.kind === 'lan:probe') {
        announce();
        return;
      }

      if (
        env.kind === 'lan:join' &&
        env.roomId === roomId &&
        env.hostSessionId === hostSessionId &&
        typeof env.clientLinkSessionId === 'string' &&
        env.clientLinkSessionId
      ) {
        const peerId = `lan-${makeSessionId()}`;
        const clientLinkSessionId = env.clientLinkSessionId;
        const placeholderCallbacks: PeerLinkCallbacks = {
          onOpen: () => {},
          onClose: () => {},
          onMessage: () => {},
        };
        let resolvedCallbacks = placeholderCallbacks;
        const { link, setRemoteSessionId } = createBroadcastOnlyLink(
          peerId,
          {
            onOpen: () => resolvedCallbacks.onOpen(),
            onClose: () => resolvedCallbacks.onClose(),
            onMessage: (msg) => resolvedCallbacks.onMessage(msg),
            onError: (reason) => resolvedCallbacks.onError?.(reason),
          },
          clientLinkSessionId
        );
        setRemoteSessionId(clientLinkSessionId);
        resolvedCallbacks = opts.onPeerJoined(peerId, link, placeholderCallbacks);
        try {
          discovery.postMessage({
            kind: 'lan:accepted',
            roomId,
            toClientLinkSessionId: clientLinkSessionId,
            hostLinkSessionId: link.sessionId,
          } satisfies LanDiscoveryEnvelope);
        } catch {
          link.close();
        }
      }
    };
  }

  announce();
  const timer = window.setInterval(announce, 2000);

  return {
    roomId,
    update: (patch) => {
      if (patch?.roomName !== undefined) roomName = patch.roomName.trim() || 'Mesa Local';
      if (patch?.hostName !== undefined) hostName = patch.hostName.trim() || 'Mestre';
      announce();
    },
    close: () => {
      if (closed) return;
      closed = true;
      window.clearInterval(timer);
      if (discovery) {
        try {
          discovery.postMessage({
            kind: 'lan:close',
            roomId,
            hostSessionId,
          } satisfies LanDiscoveryEnvelope);
        } catch {
          // ignore
        }
        discovery.onmessage = null;
        try {
          discovery.close();
        } catch {
          // ignore
        }
      }
    },
  };
}

export function subscribeLocalLanRooms(
  onRooms: (rooms: LocalLanRoomInfo[]) => void
): () => void {
  const discovery = openBroadcastChannel(BC_DISCOVERY_CHANNEL);
  if (!discovery) {
    onRooms([]);
    return () => {};
  }

  const rooms = new Map<string, LocalLanRoomInfo>();
  let closed = false;

  const emit = () => {
    if (closed) return;
    const now = Date.now();
    for (const [key, info] of rooms.entries()) {
      if (now - info.lastSeenAt > 6500) {
        rooms.delete(key);
      }
    }
    const list = Array.from(rooms.values()).sort((a, b) => a.roomName.localeCompare(b.roomName));
    onRooms(list);
  };

  discovery.onmessage = (ev: MessageEvent<unknown>) => {
    if (closed) return;
    const env = ev.data as Partial<LanDiscoveryEnvelope> | null;
    if (!env || typeof env !== 'object' || typeof env.kind !== 'string') return;

    if (
      env.kind === 'lan:announce' &&
      typeof env.roomId === 'string' &&
      typeof env.hostSessionId === 'string'
    ) {
      const key = `${env.roomId}:${env.hostSessionId}`;
      rooms.set(key, {
        roomId: env.roomId,
        hostSessionId: env.hostSessionId,
        roomName: typeof env.roomName === 'string' && env.roomName.trim() ? env.roomName.trim() : 'Mesa Local',
        hostName: typeof env.hostName === 'string' && env.hostName.trim() ? env.hostName.trim() : 'Mestre',
        playerCount: typeof env.playerCount === 'number' ? Math.max(0, env.playerCount) : 0,
        lastSeenAt: Date.now(),
      });
      emit();
      return;
    }

    if (
      env.kind === 'lan:close' &&
      typeof env.roomId === 'string' &&
      typeof env.hostSessionId === 'string'
    ) {
      rooms.delete(`${env.roomId}:${env.hostSessionId}`);
      emit();
    }
  };

  const probe = () => {
    if (closed) return;
    try {
      discovery.postMessage({ kind: 'lan:probe' } satisfies LanDiscoveryEnvelope);
    } catch {
      // ignore
    }
  };

  probe();
  const pruneTimer = window.setInterval(emit, 2500);
  const probeTimer = window.setInterval(probe, 5000);

  return () => {
    closed = true;
    window.clearInterval(pruneTimer);
    window.clearInterval(probeTimer);
    discovery.onmessage = null;
    try {
      discovery.close();
    } catch {
      // ignore
    }
  };
}

export function joinLocalLanRoom(
  id: string,
  room: LocalLanRoomInfo,
  callbacks: PeerLinkCallbacks
): Promise<PeerLink> {
  const discovery = openBroadcastChannel(BC_DISCOVERY_CHANNEL);
  if (!discovery) {
    return Promise.reject(
      new Error('Descoberta local automática indisponível neste navegador.')
    );
  }

  return new Promise<PeerLink>((resolve, reject) => {
    const { link, setRemoteSessionId } = createBroadcastOnlyLink(id, callbacks);
    let settled = false;

    const cleanupDiscovery = () => {
      window.clearTimeout(timer);
      discovery.onmessage = null;
      try {
        discovery.close();
      } catch {
        // ignore
      }
    };

    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanupDiscovery();
      link.close();
      reject(new Error('Tempo esgotado ao entrar na sala local. Verifique se ela ainda está aberta.'));
    }, 5000);

    discovery.onmessage = (ev: MessageEvent<unknown>) => {
      if (settled) return;
      const env = ev.data as Partial<LanDiscoveryEnvelope> | null;
      if (!env || typeof env !== 'object' || env.kind !== 'lan:accepted') return;
      if (
        env.roomId !== room.roomId ||
        env.toClientLinkSessionId !== link.sessionId ||
        typeof env.hostLinkSessionId !== 'string' ||
        !env.hostLinkSessionId
      ) {
        return;
      }

      settled = true;
      cleanupDiscovery();
      setRemoteSessionId(env.hostLinkSessionId);
      link._connectBroadcast?.(env.hostLinkSessionId);
      resolve(link);
    };

    try {
      discovery.postMessage({
        kind: 'lan:join',
        roomId: room.roomId,
        hostSessionId: room.hostSessionId,
        clientLinkSessionId: link.sessionId,
      } satisfies LanDiscoveryEnvelope);
    } catch {
      settled = true;
      cleanupDiscovery();
      link.close();
      reject(new Error('Não foi possível contatar a sala local.'));
    }
  });
}
