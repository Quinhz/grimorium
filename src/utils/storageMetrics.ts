import {
  CUSTOM_SPELLS_KEY,
  JOURNAL_STORAGE_KEY,
  MESA_CHANNEL_STORAGE_KEY,
  MESA_META_GENERAL_STORAGE_KEY,
  MESA_MSG_STORAGE_KEY,
  MSG_CHATS_STORAGE_KEY,
  MSG_IDENTITY_STORAGE_KEY,
  PLUGINS_STORAGE_KEY,
  SETTINGS_STORAGE_KEY,
  STORAGE_KEY,
  USER_STORAGE_KEY,
  WELCOME_SEEN_KEY,
  ZAI_STORAGE_KEY,
} from '../data/constants';
import { getOnlineConfigStatus } from './onlineConfig';
import { clearMsgMediaDb, readMsgMediaUsage } from './msgMediaDb';
import { readMusgaStorageUsage } from './musgaDb';

export const RELAY_QUEUE_STORAGE_KEY = 'yuki_relay_queue_v1';

export interface StorageCategoryMetric {
  id: 'characters' | 'journal' | 'msg' | 'plugins' | 'profile' | 'other';
  label: string;
  bytes: number;
  clearable: boolean;
}

export interface StorageSnapshot {
  localCategories: StorageCategoryMetric[];
  localTotalBytes: number;
  localQuotaBytes: number;
  booksBytes: number;
  booksCount: number;
  msgMediaBytes: number;
  msgMediaCount: number;
  musgaBytes: number;
  musgaCount: number;
  relayPendingCount: number;
  relayPendingBytes: number;
  cloudConfigured: boolean;
  cloudProjectId: string;
  cloudDailyLimit: number;
}

function byteSizeOf(str: string): number {
  try {
    return new Blob([str]).size;
  } catch {
    return str.length * 2;
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(mb < 10 ? 2 : 1)} MB`;
}

async function readBooksStorageUsage(): Promise<{ bytes: number; count: number }> {
  try {
    if (typeof indexedDB === 'undefined') return { bytes: 0, count: 0 };
    return await new Promise((resolve) => {
      const req = indexedDB.open('grimorio_books', 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains('books')) {
          req.result.createObjectStore('books', { keyPath: 'id' });
        }
      };
      req.onerror = () => resolve({ bytes: 0, count: 0 });
      req.onsuccess = () => {
        try {
          const db = req.result;
          const tx = db.transaction('books', 'readonly');
          const getAll = tx.objectStore('books').getAll();
          getAll.onerror = () => {
            db.close();
            resolve({ bytes: 0, count: 0 });
          };
          getAll.onsuccess = () => {
            const rows = (getAll.result as Array<{ blob?: Blob }>) || [];
            let bytes = 0;
            for (const row of rows) {
              if (row?.blob && typeof row.blob.size === 'number') {
                bytes += row.blob.size;
              }
            }
            db.close();
            resolve({ bytes, count: rows.length });
          };
        } catch {
          resolve({ bytes: 0, count: 0 });
        }
      };
    });
  } catch {
    return { bytes: 0, count: 0 };
  }
}

export async function inspectStorageSnapshot(): Promise<StorageSnapshot> {
  let charactersBytes = 0;
  let journalBytes = 0;
  let msgBytes = 0;
  let pluginsBytes = 0;
  let profileBytes = 0;
  let otherBytes = 0;
  let relayPendingCount = 0;
  let relayPendingBytes = 0;

  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key) continue;
      const val = localStorage.getItem(key) ?? '';
      const size = byteSizeOf(key) + byteSizeOf(val);

      if (key === RELAY_QUEUE_STORAGE_KEY) {
        relayPendingBytes += size;
        try {
          const parsed = JSON.parse(val);
          if (Array.isArray(parsed)) relayPendingCount = parsed.length;
        } catch {
          relayPendingCount = val.trim() ? 1 : 0;
        }
        continue;
      }

      if (key === STORAGE_KEY || key === CUSTOM_SPELLS_KEY) {
        charactersBytes += size;
      } else if (key === JOURNAL_STORAGE_KEY || key === ZAI_STORAGE_KEY) {
        journalBytes += size;
      } else if (
        key === MSG_CHATS_STORAGE_KEY ||
        key === MSG_IDENTITY_STORAGE_KEY ||
        key === MESA_MSG_STORAGE_KEY ||
        key === MESA_CHANNEL_STORAGE_KEY ||
        key === MESA_META_GENERAL_STORAGE_KEY
      ) {
        msgBytes += size;
      } else if (key === PLUGINS_STORAGE_KEY) {
        pluginsBytes += size;
      } else if (
        key === USER_STORAGE_KEY ||
        key === SETTINGS_STORAGE_KEY ||
        key === WELCOME_SEEN_KEY
      ) {
        profileBytes += size;
      } else {
        otherBytes += size;
      }
    }
  } catch {
    // localStorage may be blocked in strict private mode
  }

  const [books, msgMedia, musgaMedia] = await Promise.all([
    readBooksStorageUsage(),
    readMsgMediaUsage(),
    readMusgaStorageUsage(),
  ]);
  const online = getOnlineConfigStatus();

  const localCategories: StorageCategoryMetric[] = [
    { id: 'characters', label: 'Fichas e magias', bytes: charactersBytes, clearable: false },
    { id: 'journal', label: 'Diário de sessão', bytes: journalBytes, clearable: false },
    { id: 'msg', label: 'Conversas MSG e Mesa', bytes: msgBytes, clearable: true },
    { id: 'plugins', label: 'Plugins e sistemas', bytes: pluginsBytes, clearable: false },
    { id: 'profile', label: 'Perfil e preferências', bytes: profileBytes, clearable: false },
  ];
  if (otherBytes > 0) {
    localCategories.push({ id: 'other', label: 'Outros dados locais', bytes: otherBytes, clearable: false });
  }

  const localTotalBytes =
    charactersBytes + journalBytes + msgBytes + pluginsBytes + profileBytes + otherBytes;

  return {
    localCategories,
    localTotalBytes,
    localQuotaBytes: 5 * 1024 * 1024, // ~5 MB referência padrão do localStorage
    booksBytes: books.bytes,
    booksCount: books.count,
    msgMediaBytes: msgMedia.bytes,
    msgMediaCount: msgMedia.count,
    musgaBytes: musgaMedia.bytes,
    musgaCount: musgaMedia.count,
    relayPendingCount,
    relayPendingBytes,
    cloudConfigured: online.configured,
    cloudProjectId: online.projectId,
    cloudDailyLimit: online.dailyPacketLimit,
  };
}

export function clearRelayQueue(): void {
  try {
    localStorage.removeItem(RELAY_QUEUE_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function clearLocalMsgStorage(): void {
  try {
    localStorage.removeItem(MSG_CHATS_STORAGE_KEY);
    localStorage.removeItem(MESA_MSG_STORAGE_KEY);
    localStorage.removeItem(MESA_CHANNEL_STORAGE_KEY);
    localStorage.removeItem(MESA_META_GENERAL_STORAGE_KEY);
    localStorage.removeItem('yuki_msg_hidden_ids_v1');
    void clearMsgMediaDb();
  } catch {
    // ignore
  }
}
