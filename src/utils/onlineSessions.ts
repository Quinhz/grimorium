// Local multi-session registry for Online Mesa hosts.
// Important: stores multiple saved sessions locally WITHOUT auto-reconnecting all of them.
// Only an already-active session reconnects on reload/network drop.

export interface SavedOnlineSessionEntry {
  roomId: string;
  roomName: string;
  hostUid?: string;
  hostDisplayName?: string;
  campaignLabel?: string;
  visibility?: 'public' | 'private';
  maxMembers: number;
  mode?: 'economy' | 'max';
  lastOpenedAt: number;
  wasActive: boolean;
}

const SAVED_ONLINE_SESSIONS_KEY = 'yuki_saved_online_sessions_v1';
const ACTIVE_ONLINE_SESSION_KEY = 'yuki_active_online_session_v1';
const MAX_SAVED_SESSIONS = 12;

export function loadSavedOnlineSessions(): SavedOnlineSessionEntry[] {
  try {
    const raw = localStorage.getItem(SAVED_ONLINE_SESSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((e): e is SavedOnlineSessionEntry => Boolean(e && typeof e.roomId === 'string'))
      .sort((a, b) => (b.lastOpenedAt || 0) - (a.lastOpenedAt || 0))
      .slice(0, MAX_SAVED_SESSIONS);
  } catch {
    return [];
  }
}

export function upsertSavedOnlineSession(entry: SavedOnlineSessionEntry): SavedOnlineSessionEntry[] {
  const prev = loadSavedOnlineSessions().filter((s) => s.roomId !== entry.roomId);
  const next = [entry, ...prev].slice(0, MAX_SAVED_SESSIONS);
  try {
    localStorage.setItem(SAVED_ONLINE_SESSIONS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export function markSavedOnlineSessionInactive(roomId: string): SavedOnlineSessionEntry[] {
  const next = loadSavedOnlineSessions().map((s) =>
    s.roomId === roomId ? { ...s, wasActive: false } : s
  );
  try {
    localStorage.setItem(SAVED_ONLINE_SESSIONS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function removeSavedOnlineSession(roomId: string): SavedOnlineSessionEntry[] {
  const next = loadSavedOnlineSessions().filter((s) => s.roomId !== roomId);
  try {
    localStorage.setItem(SAVED_ONLINE_SESSIONS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function setActiveOnlineSessionPointer(
  pointer: { roomId: string; role: 'host' | 'client'; roomName: string } | null
): void {
  try {
    if (!pointer) {
      localStorage.removeItem(ACTIVE_ONLINE_SESSION_KEY);
      return;
    }
    localStorage.setItem(ACTIVE_ONLINE_SESSION_KEY, JSON.stringify({
      ...pointer,
      savedAt: Date.now(),
    }));
  } catch {
    // ignore
  }
}

export function getActiveOnlineSessionPointer(): {
  roomId: string;
  role: 'host' | 'client';
  roomName: string;
  savedAt: number;
} | null {
  try {
    const raw = localStorage.getItem(ACTIVE_ONLINE_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      roomId?: string;
      role?: string;
      roomName?: string;
      savedAt?: number;
    };
    if (!parsed.roomId || (parsed.role !== 'host' && parsed.role !== 'client')) return null;
    return {
      roomId: parsed.roomId,
      role: parsed.role,
      roomName: parsed.roomName || parsed.roomId,
      savedAt: Number(parsed.savedAt) || Date.now(),
    };
  } catch {
    return null;
  }
}
