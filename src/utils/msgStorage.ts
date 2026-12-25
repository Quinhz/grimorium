import {
  MESA_CHANNEL_STORAGE_KEY,
  MESA_META_GENERAL_STORAGE_KEY,
  MESA_MSG_STORAGE_KEY,
  MSG_CHATS_STORAGE_KEY,
  MSG_HIDDEN_IDS_STORAGE_KEY,
  MSG_IDENTITY_STORAGE_KEY,
} from '../data/constants';
import type {
  MasterChannelMessage,
  MesaMsgState,
  MsgChat,
  MsgIdentity,
} from '../types';
import { uid } from './storage';
import { offloadMediaForLocalStorage } from './msgMediaDb';

export function makeMesaThreadKey(accountA: string, accountB: string): string {
  return accountA < accountB ? `${accountA}::${accountB}` : `${accountB}::${accountA}`;
}

export function loadMsgChats(): MsgChat[] {
  try {
    const raw = localStorage.getItem(MSG_CHATS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((c): c is MsgChat => Boolean(c && typeof c === 'object' && typeof c.id === 'string'))
      .map((c) => ({
        id: c.id,
        peerDeviceId: String(c.peerDeviceId || c.id),
        name: String(c.name || 'Contato'),
        subtitle: String(c.subtitle || ''),
        avatar: typeof c.avatar === 'string' ? c.avatar : undefined,
        unread: Math.max(0, Number(c.unread) || 0),
        messages: Array.isArray(c.messages) ? c.messages.slice(-200) : [],
        updatedAt: Number(c.updatedAt) || Date.now(),
        source:
          c.source === 'group'
            ? 'group'
            : c.source === 'mesa'
            ? 'mesa'
            : 'qr',
        mesaMyAccountId:
          typeof c.mesaMyAccountId === 'string' ? c.mesaMyAccountId : undefined,
        mesaPeerAccountId:
          typeof c.mesaPeerAccountId === 'string' ? c.mesaPeerAccountId : undefined,
        mesaGroupId:
          typeof c.mesaGroupId === 'string' ? c.mesaGroupId : undefined,
        groupDescription:
          typeof c.groupDescription === 'string' ? c.groupDescription : undefined,
        groupMembers: Array.isArray(c.groupMembers) ? c.groupMembers : undefined,
      }));
  } catch {
    return [];
  }
}

export function saveMsgChats(chats: MsgChat[]): boolean {
  try {
    const trimmed = chats.map((c) => ({
      ...c,
      messages: c.messages.slice(-150).map((m) =>
        m.imageDataUrl || m.audioDataUrl
          ? {
              ...m,
              imageDataUrl: m.imageDataUrl
                ? offloadMediaForLocalStorage(m.imageDataUrl)
                : undefined,
              audioDataUrl: m.audioDataUrl
                ? offloadMediaForLocalStorage(m.audioDataUrl)
                : undefined,
            }
          : m
      ),
    }));
    localStorage.setItem(MSG_CHATS_STORAGE_KEY, JSON.stringify(trimmed));
    return true;
  } catch {
    return false;
  }
}

export function loadMesaMsgState(): MesaMsgState {
  try {
    const raw = localStorage.getItem(MESA_MSG_STORAGE_KEY);
    if (!raw) return { accounts: [], threads: [], groups: [] };
    const parsed = JSON.parse(raw) as Partial<MesaMsgState>;
    const accounts = Array.isArray(parsed?.accounts)
      ? parsed.accounts
          .filter((a) => Boolean(a && typeof a.id === 'string'))
          .map((a) => ({
            id: a.id,
            kind: (a.kind === 'player' ? 'player' : 'npc') as 'player' | 'npc',
            peerId: undefined,
            name: String(a.name || 'Conta'),
            subtitle: String(a.subtitle || ''),
            avatar: typeof a.avatar === 'string' ? a.avatar : undefined,
            online: a.kind !== 'player',
            isHostSelf: a.isHostSelf === true ? true : undefined,
            createdAt: Number(a.createdAt) || Date.now(),
          }))
      : [];
    const threads = Array.isArray(parsed?.threads)
      ? parsed.threads
          .filter(
            (t) =>
              Boolean(
                t &&
                  typeof t.key === 'string' &&
                  typeof t.accountA === 'string' &&
                  typeof t.accountB === 'string'
              )
          )
          .map((t) => ({
            key: t.key,
            accountA: t.accountA,
            accountB: t.accountB,
            messages: Array.isArray(t.messages) ? t.messages.slice(-150) : [],
            updatedAt: Number(t.updatedAt) || Date.now(),
          }))
      : [];
    const groups = Array.isArray(parsed?.groups)
      ? parsed.groups
          .filter((g) => Boolean(g && typeof g.id === 'string'))
          .map((g) => ({
            id: String(g.id),
            name: String(g.name || 'Grupo'),
            description: typeof g.description === 'string' ? g.description : '',
            avatar: typeof g.avatar === 'string' ? g.avatar : undefined,
            memberAccountIds: Array.isArray(g.memberAccountIds)
              ? Array.from(
                  new Set(
                    g.memberAccountIds.filter(
                      (id): id is string => typeof id === 'string' && Boolean(id)
                    )
                  )
                )
              : [],
            messages: Array.isArray(g.messages) ? g.messages.slice(-150) : [],
            createdAt: Number(g.createdAt) || Date.now(),
            updatedAt: Number(g.updatedAt) || Number(g.createdAt) || Date.now(),
          }))
      : [];
    return { accounts, threads, groups };
  } catch {
    return { accounts: [], threads: [], groups: [] };
  }
}

export function saveMesaMsgState(state: MesaMsgState): boolean {
  try {
    const trimmed: MesaMsgState = {
      accounts: state.accounts.map((a) => ({
        ...a,
        peerId: undefined,
      })),
      threads: state.threads.map((t) => ({
        ...t,
        messages: t.messages.slice(-120).map((m) =>
          m.imageDataUrl || m.audioDataUrl
            ? {
                ...m,
                imageDataUrl: m.imageDataUrl
                  ? offloadMediaForLocalStorage(m.imageDataUrl)
                  : undefined,
                audioDataUrl: m.audioDataUrl
                  ? offloadMediaForLocalStorage(m.audioDataUrl)
                  : undefined,
              }
            : m
        ),
      })),
      groups: (state.groups || []).map((g) => ({
        ...g,
        messages: g.messages.slice(-120).map((m) =>
          m.imageDataUrl || m.audioDataUrl
            ? {
                ...m,
                imageDataUrl: m.imageDataUrl
                  ? offloadMediaForLocalStorage(m.imageDataUrl)
                  : undefined,
                audioDataUrl: m.audioDataUrl
                  ? offloadMediaForLocalStorage(m.audioDataUrl)
                  : undefined,
              }
            : m
        ),
      })),
    };
    localStorage.setItem(MESA_MSG_STORAGE_KEY, JSON.stringify(trimmed));
    return true;
  } catch {
    return false;
  }
}

function loadChannelList(storageKey: string, fallbackAuthor: string): MasterChannelMessage[] {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((m) => Boolean(m && typeof m.id === 'string'))
      .map((m) => ({
        id: String(m.id),
        authorName: String(m.authorName || fallbackAuthor),
        authorPeerId:
          typeof m.authorPeerId === 'string' && m.authorPeerId.trim()
            ? m.authorPeerId
            : undefined,
        authorIsHost:
          typeof m.authorIsHost === 'boolean' ? m.authorIsHost : undefined,
        text: typeof m.text === 'string' ? m.text : '',
        imageDataUrl:
          typeof m.imageDataUrl === 'string' ? m.imageDataUrl : undefined,
        audioDataUrl:
          typeof m.audioDataUrl === 'string' ? m.audioDataUrl : undefined,
        audioDuration:
          typeof m.audioDuration === 'number' && Number.isFinite(m.audioDuration)
            ? m.audioDuration
            : undefined,
        replyTo:
          m.replyTo && typeof m.replyTo === 'object' && typeof m.replyTo.id === 'string'
            ? m.replyTo
            : undefined,
        forwardedFrom:
          typeof m.forwardedFrom === 'string' && m.forwardedFrom.trim()
            ? m.forwardedFrom
            : undefined,
        timestamp: Number(m.timestamp) || Date.now(),
      }))
      .slice(-150);
  } catch {
    return [];
  }
}

function saveChannelList(storageKey: string, messages: MasterChannelMessage[]): boolean {
  try {
    localStorage.setItem(
      storageKey,
      JSON.stringify(
        messages.slice(-150).map((m) =>
          m.imageDataUrl || m.audioDataUrl
            ? {
                ...m,
                imageDataUrl: m.imageDataUrl
                  ? offloadMediaForLocalStorage(m.imageDataUrl)
                  : undefined,
                audioDataUrl: m.audioDataUrl
                  ? offloadMediaForLocalStorage(m.audioDataUrl)
                  : undefined,
              }
            : m
        )
      )
    );
    return true;
  } catch {
    return false;
  }
}

export function loadMasterChannel(): MasterChannelMessage[] {
  return loadChannelList(MESA_CHANNEL_STORAGE_KEY, 'Mestre');
}

export function saveMasterChannel(messages: MasterChannelMessage[]): boolean {
  return saveChannelList(MESA_CHANNEL_STORAGE_KEY, messages);
}

export function loadMetaGeneral(): MasterChannelMessage[] {
  return loadChannelList(MESA_META_GENERAL_STORAGE_KEY, 'Jogador');
}

export function saveMetaGeneral(messages: MasterChannelMessage[]): boolean {
  return saveChannelList(MESA_META_GENERAL_STORAGE_KEY, messages);
}

export function loadHiddenMsgIds(): Set<string> {
  try {
    const raw = localStorage.getItem(MSG_HIDDEN_IDS_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(
      parsed.filter((id): id is string => typeof id === 'string' && Boolean(id)).slice(-500)
    );
  } catch {
    return new Set();
  }
}

export function saveHiddenMsgIds(ids: Set<string>): void {
  try {
    localStorage.setItem(
      MSG_HIDDEN_IDS_STORAGE_KEY,
      JSON.stringify(Array.from(ids).slice(-500))
    );
  } catch {
    // ignore
  }
}

export function loadMsgIdentity(defaultName: string): MsgIdentity {
  try {
    const raw = localStorage.getItem(MSG_IDENTITY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<MsgIdentity>;
      if (parsed && typeof parsed.deviceId === 'string' && parsed.deviceId) {
        return {
          deviceId: parsed.deviceId,
          displayName: String(parsed.displayName || defaultName || 'Jogador'),
          subtitle: String(parsed.subtitle || 'Celular'),
          avatar: typeof parsed.avatar === 'string' ? parsed.avatar : undefined,
          characterId: typeof parsed.characterId === 'string' ? parsed.characterId : undefined,
        };
      }
    }
  } catch {
    // fallback
  }
  const initial: MsgIdentity = {
    deviceId: `msg_${uid()}`,
    displayName: defaultName || 'Jogador',
    subtitle: 'Celular',
  };
  saveMsgIdentity(initial);
  return initial;
}

export function saveMsgIdentity(identity: MsgIdentity): void {
  try {
    localStorage.setItem(MSG_IDENTITY_STORAGE_KEY, JSON.stringify(identity));
  } catch {
    // ignore
  }
}

export function compressDataUrlForP2P(
  source: string,
  maxDim = 96,
  quality = 0.72
): Promise<string | undefined> {
  return new Promise((resolve) => {
    if (!source) {
      resolve(undefined);
      return;
    }
    const img = new Image();
    img.onload = () => {
      try {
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
        resolve(out.length <= 55000 ? out : undefined);
      } catch {
        resolve(undefined);
      }
    };
    img.onerror = () => resolve(undefined);
    img.src = source;
  });
}

export function compressFileForP2P(
  file: File,
  maxDim = 480,
  quality = 0.7
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        try {
          const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
          const w = Math.max(1, Math.round((img.width || maxDim) * scale));
          const h = Math.max(1, Math.round((img.height || maxDim) * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Falha ao processar imagem.'));
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          const out = canvas.toDataURL('image/jpeg', quality);
          resolve(out);
        } catch (err) {
          reject(err);
        }
      };
      img.onerror = () => reject(new Error('Imagem inválida.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Erro ao ler arquivo.'));
    reader.readAsDataURL(file);
  });
}
