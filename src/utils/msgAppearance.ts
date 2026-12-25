export type MsgWallpaperKind = 'none' | 'solid' | 'gradient' | 'image';

export interface MsgWallpaperConfig {
  kind: MsgWallpaperKind;
  value: string;
  dim?: number;  // 0..70 (%) overlay for readability
  blur?: number; // 0..12 (px) subtle blur for image wallpapers
}

export interface MsgWallpaperMap {
  default?: MsgWallpaperConfig;
  [scopeKey: string]: MsgWallpaperConfig | undefined;
}

export const MSG_WALLPAPERS_KEY = 'yuki_msg_wallpapers_v1';
const WP_DB_NAME = 'yuki_msg_wallpapers_db';
const WP_STORE_NAME = 'images';
export const MAX_WALLPAPER_BYTES = 6 * 1024 * 1024; // 6 MB

export interface WallpaperSwatch {
  id: string;
  label: string;
  kind: 'solid' | 'gradient';
  value: string;
  defaultDim?: number;
}

export const SOLID_WALLPAPER_PRESETS: WallpaperSwatch[] = [
  { id: 'paper', label: 'Papel quente', kind: 'solid', value: '#f3efe6' },
  { id: 'mist', label: 'Neblina', kind: 'solid', value: '#e7edf2' },
  { id: 'sage', label: 'Sálvia', kind: 'solid', value: '#e4ece6' },
  { id: 'slate', label: 'Ardósia', kind: 'solid', value: '#262b34' },
  { id: 'midnight', label: 'Meia-noite', kind: 'solid', value: '#131822' },
  { id: 'wine', label: 'Vinho', kind: 'solid', value: '#24171d' },
];

export const GRADIENT_WALLPAPER_PRESETS: WallpaperSwatch[] = [
  {
    id: 'aurora',
    label: 'Aurora fria',
    kind: 'gradient',
    value: 'linear-gradient(155deg, #e0f2fe 0%, #ede9fe 52%, #f1f5f9 100%)',
  },
  {
    id: 'parchment',
    label: 'Pergaminho',
    kind: 'gradient',
    value: 'linear-gradient(160deg, #f6efe2 0%, #e8dfd1 55%, #ded5c7 100%)',
  },
  {
    id: 'blush',
    label: 'Névoa rosa',
    kind: 'gradient',
    value: 'linear-gradient(160deg, #f7e9ee 0%, #ece7f2 55%, #e5ebf3 100%)',
  },
  {
    id: 'dusk',
    label: 'Crepúsculo',
    kind: 'gradient',
    value: 'linear-gradient(160deg, #1b2230 0%, #2a2438 55%, #161922 100%)',
  },
  {
    id: 'ocean',
    label: 'Oceano',
    kind: 'gradient',
    value: 'linear-gradient(160deg, #0f2027 0%, #1d3540 50%, #131c24 100%)',
  },
  {
    id: 'forest',
    label: 'Floresta',
    kind: 'gradient',
    value: 'linear-gradient(160deg, #14221d 0%, #1f3329 52%, #111815 100%)',
  },
];

export function loadMsgWallpapers(): MsgWallpaperMap {
  try {
    const raw = localStorage.getItem(MSG_WALLPAPERS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as MsgWallpaperMap;
  } catch {
    return {};
  }
}

export function saveMsgWallpapers(map: MsgWallpaperMap): void {
  try {
    localStorage.setItem(MSG_WALLPAPERS_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

export function resolveEffectiveWallpaper(
  map: MsgWallpaperMap,
  scopeKey: string,
  accountDefaultKey?: string
): MsgWallpaperConfig | null {
  const custom = map[scopeKey];
  if (custom) {
    return custom.kind === 'none' ? null : custom;
  }
  if (accountDefaultKey && map[accountDefaultKey]) {
    const acctDef = map[accountDefaultKey]!;
    return acctDef.kind === 'none' ? null : acctDef;
  }
  const fallback = map.default;
  if (!fallback || fallback.kind === 'none') return null;
  return fallback;
}

function openWallpaperDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      const req = indexedDB.open(WP_DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(WP_STORE_NAME)) {
          req.result.createObjectStore(WP_STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onerror = () => resolve(null);
      req.onsuccess = () => resolve(req.result);
    } catch {
      resolve(null);
    }
  });
}

export async function saveWallpaperImage(id: string, dataUrl: string): Promise<void> {
  const db = await openWallpaperDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(WP_STORE_NAME, 'readwrite');
      tx.objectStore(WP_STORE_NAME).put({ id, dataUrl, updatedAt: Date.now() });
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

export async function loadAllWallpaperImages(): Promise<Record<string, string>> {
  const db = await openWallpaperDb();
  if (!db) return {};
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(WP_STORE_NAME, 'readonly');
      const req = tx.objectStore(WP_STORE_NAME).getAll();
      req.onerror = () => {
        db.close();
        resolve({});
      };
      req.onsuccess = () => {
        const out: Record<string, string> = {};
        const rows = (req.result as Array<{ id?: string; dataUrl?: string }>) || [];
        for (const row of rows) {
          if (row?.id && typeof row.dataUrl === 'string') {
            out[row.id] = row.dataUrl;
          }
        }
        db.close();
        resolve(out);
      };
    } catch {
      try {
        db.close();
      } catch {
        // ignore
      }
      resolve({});
    }
  });
}

export async function deleteWallpaperImage(id: string): Promise<void> {
  const db = await openWallpaperDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(WP_STORE_NAME, 'readwrite');
      tx.objectStore(WP_STORE_NAME).delete(id);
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

export async function prepareWallpaperFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Selecione um arquivo de imagem válido.');
  }
  if (file.size > MAX_WALLPAPER_BYTES) {
    throw new Error('Imagem muito grande. Use um arquivo de até 6 MB.');
  }
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Falha ao ler a imagem.'));
    reader.readAsDataURL(file);
  });
  // Resize overly large images gently for smooth scrolling and quick storage
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Imagem inválida.'));
      el.src = rawUrl;
    });
    const maxDim = 1600;
    if (img.width <= maxDim && img.height <= maxDim && file.size <= 1.2 * 1024 * 1024) {
      return rawUrl;
    }
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return rawUrl;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const webp = canvas.toDataURL('image/webp', 0.84);
    if (webp.startsWith('data:image/webp')) return webp;
    return canvas.toDataURL('image/jpeg', 0.84);
  } catch {
    return rawUrl;
  }
}

export function buildWallpaperKey(scopeKey: string): string {
  const safe = scopeKey.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return `wp_${safe}_${Date.now().toString(36)}`;
}
