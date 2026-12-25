import type { ConnectedPlayer, MesaFeedEntry } from '../types';

const STORAGE_KEY = 'yuki_local_host_session_v1';

export interface SavedLocalHostSession {
  hostName: string;
  localLanOpen: boolean;
  feed: MesaFeedEntry[];
  players: ConnectedPlayer[];
  savedAt: number;
}

export function loadSavedLocalHostSession(): SavedLocalHostSession | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedLocalHostSession>;
    if (!parsed || typeof parsed !== 'object') return null;
    if (!Array.isArray(parsed.feed) || !Array.isArray(parsed.players)) return null;
    return {
      hostName: typeof parsed.hostName === 'string' && parsed.hostName.trim() ? parsed.hostName.trim() : 'Mestre',
      localLanOpen: Boolean(parsed.localLanOpen),
      feed: parsed.feed.slice(-50),
      players: parsed.players.slice(0, 30).map((p) => ({
        ...p,
        status: 'disconnected' as const,
      })),
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function saveLocalHostSession(session: SavedLocalHostSession): void {
  try {
    const compact: SavedLocalHostSession = {
      hostName: session.hostName || 'Mestre',
      localLanOpen: Boolean(session.localLanOpen),
      feed: session.feed.slice(-50),
      players: session.players.slice(0, 30).map((p) => ({
        ...p,
        // Strip heavy portrait blobs so localStorage stays lean and reliable
        character: {
          ...p.character,
          portraitImage: p.character.portraitImage?.startsWith('data:')
            ? ''
            : p.character.portraitImage,
          extra: p.character.extra
            ? {
                ...p.character.extra,
                portrait: p.character.extra.portrait?.startsWith('data:')
                  ? ''
                  : p.character.extra.portrait,
              }
            : p.character.extra,
        },
        status: 'disconnected' as const,
      })),
      savedAt: Date.now(),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
  } catch {
    // ignore quota errors silently
  }
}

export function clearSavedLocalHostSession(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}
