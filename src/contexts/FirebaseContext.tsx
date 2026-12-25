import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  auth,
  ensureUserDocuments,
  fetchSystemConfigDoc,
  formatDateTimePtBr,
  formatFriendlyFirebaseError,
  isUserPassActive,
  listAllUsersForAdmin,
  listInviteUses,
  listMyInvites,
  loginWithGooglePopup,
  logoutFromFirebase,
  subscribeAdminUsers,
  subscribeMyInvites,
  subscribeOwnUserDoc,
  testConnection,
  timestampToMillis,
  type UserAccessStatus,
  type YukiInviteDoc,
  type YukiUserPublicDoc,
} from '../firebase';
import {
  DEFAULT_SYSTEM_CONFIG,
  type SystemGovernanceConfig,
} from '../utils/quotaGovernance';
import {
  recordAdminUsageSnapshots,
  recordPersonalUsageSnapshot,
} from '../utils/usageHistory';

export type OnlineNotificationKind = 'access_request' | 'user_login' | 'invite_used';

export interface OnlineNotificationItem {
  id: string;
  kind: OnlineNotificationKind;
  title: string;
  detail: string;
  timestampMs: number;
  read: boolean;
}

export interface OnlineToastAlert {
  seq: number;
  message: string;
}

interface FirebaseContextValue {
  user: User | null;
  authReady: boolean;
  userDoc: YukiUserPublicDoc | null;
  isAdmin: boolean;
  isApproved: boolean;
  hasActivePass: boolean;
  systemConfig: SystemGovernanceConfig;
  refreshSystemConfig: () => Promise<void>;
  loadingProfile: boolean;
  authError: string | null;
  adminUsers: YukiUserPublicDoc[];
  loadingAdminUsers: boolean;
  myInvites: YukiInviteDoc[];
  loadingMyInvites: boolean;
  onlineNotifications: OnlineNotificationItem[];
  unreadNotificationsCount: number;
  latestToastAlert: OnlineToastAlert | null;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  refreshAdminUsers: () => Promise<void>;
  refreshMyInvites: () => Promise<void>;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  clearNotifications: () => void;
  clearAuthError: () => void;
  patchUserDocLocal: (next: YukiUserPublicDoc) => void;
  acquireOnlineLiveSync: () => () => void;
}

const NOTIFICATIONS_STORAGE_PREFIX = 'yuki_online_notifications_';
const ADMIN_WATERMARK_PREFIX = 'yuki_admin_seen_users_ms_';
const INVITE_SEEN_PREFIX = 'yuki_invite_seen_uses_';
const MAX_STORED_NOTIFICATIONS = 40;

function readStorageJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeStorageJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

function readAdminWatermarkMs(uid: string): number {
  try {
    const raw = localStorage.getItem(`${ADMIN_WATERMARK_PREFIX}${uid}`);
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function writeAdminWatermarkMs(uid: string, ms: number): void {
  try {
    localStorage.setItem(`${ADMIN_WATERMARK_PREFIX}${uid}`, String(ms));
  } catch {
    // ignore
  }
}

function pushDesktopNotification(title: string, body: string): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    new Notification(title, {
      body,
      icon: '/android-chrome-192x192.png',
    });
  } catch {
    // ignore on platforms disallowing constructor directly
  }
}

function mergeNotifications(
  prev: OnlineNotificationItem[],
  incoming: OnlineNotificationItem[]
): OnlineNotificationItem[] {
  if (incoming.length === 0) return prev;
  const map = new Map<string, OnlineNotificationItem>();
  for (const item of prev) {
    map.set(item.id, item);
  }
  for (const item of incoming) {
    const existing = map.get(item.id);
    if (existing) {
      map.set(item.id, {
        ...existing,
        ...item,
        read: existing.read && item.timestampMs <= existing.timestampMs,
      });
    } else {
      map.set(item.id, item);
    }
  }
  return Array.from(map.values())
    .sort((a, b) => b.timestampMs - a.timestampMs)
    .slice(0, MAX_STORED_NOTIFICATIONS);
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

export const FirebaseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [userDoc, setUserDoc] = useState<YukiUserPublicDoc | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [adminUsers, setAdminUsers] = useState<YukiUserPublicDoc[]>([]);
  const [loadingAdminUsers, setLoadingAdminUsers] = useState(false);
  const [myInvites, setMyInvites] = useState<YukiInviteDoc[]>([]);
  const [loadingMyInvites, setLoadingMyInvites] = useState(false);

  const [onlineNotifications, setOnlineNotifications] = useState<OnlineNotificationItem[]>([]);
  const [latestToastAlert, setLatestToastAlert] = useState<OnlineToastAlert | null>(null);
  const [systemConfig, setSystemConfig] = useState<SystemGovernanceConfig>(DEFAULT_SYSTEM_CONFIG);
  const [liveSyncCount, setLiveSyncCount] = useState(0);
  const toastSeqRef = useRef(0);

  const acquireOnlineLiveSync = useCallback(() => {
    setLiveSyncCount((n) => n + 1);
    return () => {
      setLiveSyncCount((n) => Math.max(0, n - 1));
    };
  }, []);

  const emitToastAlert = useCallback((message: string, desktopTitle?: string) => {
    toastSeqRef.current += 1;
    setLatestToastAlert({ seq: toastSeqRef.current, message });
    if (desktopTitle) {
      pushDesktopNotification(desktopTitle, message);
    }
  }, []);

  const appendNotifications = useCallback(
    (uid: string, items: OnlineNotificationItem[]) => {
      if (items.length === 0) return;
      setOnlineNotifications((prev) => {
        const next = mergeNotifications(prev, items);
        writeStorageJson(`${NOTIFICATIONS_STORAGE_PREFIX}${uid}`, next);
        return next;
      });
    },
    []
  );

  const loadProfile = useCallback(async (activeUser: User | null) => {
    if (!activeUser) {
      setUserDoc(null);
      return;
    }
    setLoadingProfile(true);
    setAuthError(null);
    try {
      const profile = await ensureUserDocuments(activeUser);
      setUserDoc(profile);
    } catch (err) {
      setAuthError(formatFriendlyFirebaseError(err));
    } finally {
      setLoadingProfile(false);
    }
  }, []);

  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      void loadProfile(nextUser);
    });
    return () => unsub();
  }, [loadProfile]);

  // Carrega histórico salvo de notificações do usuário atual
  useEffect(() => {
    if (!user) {
      setOnlineNotifications([]);
      setAdminUsers([]);
      setMyInvites([]);
      return;
    }
    const stored = readStorageJson<OnlineNotificationItem[]>(
      `${NOTIFICATIONS_STORAGE_PREFIX}${user.uid}`,
      []
    );
    setOnlineNotifications(Array.isArray(stored) ? stored : []);
  }, [user]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      const logged = await loginWithGooglePopup();
      setUser(logged);
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: string }).code || '')
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      setAuthError(formatFriendlyFirebaseError(err));
    }
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    try {
      await logoutFromFirebase();
      setUser(null);
      setUserDoc(null);
      setAdminUsers([]);
      setMyInvites([]);
      setOnlineNotifications([]);
    } catch (err) {
      setAuthError(formatFriendlyFirebaseError(err));
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    await loadProfile(auth.currentUser);
  }, [loadProfile]);

  const refreshSystemConfig = useCallback(async () => {
    if (!auth.currentUser) return;
    const cfg = await fetchSystemConfigDoc();
    if (cfg) {
      setSystemConfig(cfg);
    }
  }, []);

  useEffect(() => {
    if (!authReady || !user?.emailVerified) return;
    void refreshSystemConfig();
  }, [authReady, user?.uid, user?.emailVerified, refreshSystemConfig]);

  // Papel exibido na interface vem sempre do documento protegido no Firestore.
  // A segurança real é aplicada exclusivamente nas regras do servidor (firestore.rules).
  const isAdmin = Boolean(user?.emailVerified && userDoc?.role === 'admin');
  const isApproved = isAdmin || userDoc?.status === 'approved';
  const hasActivePass = isUserPassActive(userDoc);

  // Listener pontual em tempo real SOMENTE enquanto a conta estiver pendente
  // (atualiza instantaneamente quando o Dev aprovar, e encerra ao aprovar para economizar leituras).
  useEffect(() => {
    if (!authReady || !user || !userDoc || userDoc.status !== 'pending') return;
    const unsub = subscribeOwnUserDoc(user.uid, (next) => {
      if (!next) return;
      setUserDoc(next);
      if (next.status === 'approved') {
        emitToastAlert('Seu acesso à Ponte Online foi liberado.', 'Acesso liberado no Yuki');
      }
    });
    return () => unsub();
  }, [authReady, user, userDoc?.status, emitToastAlert]);

  const patchUserDocLocal = useCallback((next: YukiUserPublicDoc) => {
    setUserDoc(next);
  }, []);

  // ---------- Listener em tempo real: Usuários (Admin) ----------
  const adminSnapInitRef = useRef(false);
  const adminInitUidRef = useRef<string | null>(null);
  const invitesInitUidRef = useRef<string | null>(null);
  const prevAdminUsersRef = useRef<
    Map<string, { status: UserAccessStatus; updatedAtMs: number }>
  >(new Map());

  const processAdminUsersRows = useCallback(
    (adminUid: string, rows: YukiUserPublicDoc[]) => {
      setAdminUsers(rows);
      setLoadingAdminUsers(false);

      const storedWatermark = readAdminWatermarkMs(adminUid);
      const baselineWatermark =
        storedWatermark > 0 ? storedWatermark : Date.now() - 24 * 60 * 60 * 1000;

      let maxObservedMs = storedWatermark;
      const freshItems: OnlineNotificationItem[] = [];
      const liveAlerts: string[] = [];

      if (!adminSnapInitRef.current) {
        adminSnapInitRef.current = true;
        let pendingCount = 0;
        let recentLoginCount = 0;

        for (const u of rows) {
          if (u.uid === adminUid) continue;
          const createdMs = timestampToMillis(u.createdAt);
          const updatedMs = Math.max(timestampToMillis(u.updatedAt), createdMs);
          if (updatedMs > maxObservedMs) maxObservedMs = updatedMs;

          prevAdminUsersRef.current.set(u.uid, {
            status: u.status,
            updatedAtMs: updatedMs,
          });

          if (u.status === 'pending') {
            pendingCount += 1;
            freshItems.push({
              id: `req:${u.uid}`,
              kind: 'access_request',
              title: `${u.displayName} pediu acesso`,
              detail: `Pedido em ${formatDateTimePtBr(u.createdAt || u.updatedAt)}`,
              timestampMs: updatedMs || Date.now(),
              read: false,
            });
          } else if (u.status === 'approved' && updatedMs > baselineWatermark) {
            recentLoginCount += 1;
            freshItems.push({
              id: `login:${u.uid}:${updatedMs}`,
              kind: 'user_login',
              title: `${u.displayName} acessou o app`,
              detail: `Entrou em ${formatDateTimePtBr(u.updatedAt || u.createdAt)}`,
              timestampMs: updatedMs,
              read: false,
            });
          }
        }

        if (freshItems.length > 0) {
          appendNotifications(adminUid, freshItems);
        }

        if (pendingCount > 0 && recentLoginCount > 0) {
          emitToastAlert(
            `${pendingCount} pedido(s) pendente(s) e ${recentLoginCount} acesso(s) recente(s) no Online.`,
            'Notificações Yuki Online'
          );
        } else if (pendingCount > 0) {
          emitToastAlert(
            pendingCount === 1
              ? '1 pedido de acesso aguardando aprovação em Configurações → Online.'
              : `${pendingCount} pedidos de acesso aguardando aprovação em Configurações → Online.`,
            'Pedido de acesso no Yuki'
          );
        } else if (recentLoginCount > 0) {
          emitToastAlert(
            recentLoginCount === 1
              ? `${freshItems[0].title} (${freshItems[0].detail.replace('Entrou em ', '')}).`
              : `${recentLoginCount} acessos recentes registrados em Configurações → Online.`,
            'Acessos no Yuki'
          );
        }

        if (maxObservedMs > storedWatermark) {
          writeAdminWatermarkMs(adminUid, maxObservedMs);
        }
        return;
      }

      const resolvedUids: string[] = [];
      for (const u of rows) {
        if (u.uid === adminUid) continue;
        const createdMs = timestampToMillis(u.createdAt);
        const updatedMs = Math.max(timestampToMillis(u.updatedAt), createdMs);
        if (updatedMs > maxObservedMs) maxObservedMs = updatedMs;

        const prev = prevAdminUsersRef.current.get(u.uid);
        prevAdminUsersRef.current.set(u.uid, {
          status: u.status,
          updatedAtMs: updatedMs,
        });

        if (prev?.status === 'pending' && u.status !== 'pending') {
          resolvedUids.push(`req:${u.uid}`);
        }

        if ((!prev && u.status === 'pending') || (prev && prev.status !== 'pending' && u.status === 'pending')) {
          const detail = `Pedido em ${formatDateTimePtBr(u.createdAt || u.updatedAt)}`;
          freshItems.push({
            id: `req:${u.uid}`,
            kind: 'access_request',
            title: `${u.displayName} pediu acesso`,
            detail,
            timestampMs: updatedMs || Date.now(),
            read: false,
          });
          liveAlerts.push(`${u.displayName} pediu acesso (${formatDateTimePtBr(u.createdAt || u.updatedAt)}).`);
        } else if (prev?.status === 'pending' && u.status === 'pending' && updatedMs > prev.updatedAtMs) {
          const timeStr = formatDateTimePtBr(u.updatedAt || u.createdAt);
          freshItems.push({
            id: `req:${u.uid}`,
            kind: 'access_request',
            title: `${u.displayName} (pendente) acessou o app`,
            detail: `Pedido: ${formatDateTimePtBr(u.createdAt)} · Última tentativa: ${timeStr}`,
            timestampMs: updatedMs,
            read: false,
          });
          liveAlerts.push(`${u.displayName} (pendente) acessou às ${timeStr}.`);
        } else if (
          u.status === 'approved' &&
          ((!prev && updatedMs > baselineWatermark) || (prev && updatedMs > prev.updatedAtMs))
        ) {
          const timeStr = formatDateTimePtBr(u.updatedAt || u.createdAt);
          freshItems.push({
            id: `login:${u.uid}:${updatedMs}`,
            kind: 'user_login',
            title: `${u.displayName} acessou o app`,
            detail: `Entrou em ${timeStr}`,
            timestampMs: updatedMs,
            read: false,
          });
          liveAlerts.push(`${u.displayName} acessou o app (${timeStr}).`);
        }
      }

      if (resolvedUids.length > 0) {
        setOnlineNotifications((prev) => {
          const resolvedSet = new Set(resolvedUids);
          const next = prev.map((n) =>
            resolvedSet.has(n.id) ? { ...n, read: true } : n
          );
          writeStorageJson(`${NOTIFICATIONS_STORAGE_PREFIX}${adminUid}`, next);
          return next;
        });
      }

      if (freshItems.length > 0) {
        appendNotifications(adminUid, freshItems);
      }
      if (liveAlerts.length > 0) {
        emitToastAlert(liveAlerts[0], 'Atividade no Yuki Online');
      }
      if (maxObservedMs > storedWatermark) {
        writeAdminWatermarkMs(adminUid, maxObservedMs);
      }
    },
    [appendNotifications, emitToastAlert]
  );

  // ---------- Verificação única na abertura + Listener ao vivo somente com painel Online aberto ----------
  useEffect(() => {
    if (!authReady || !user || !isAdmin) {
      adminSnapInitRef.current = false;
      adminInitUidRef.current = null;
      prevAdminUsersRef.current = new Map();
      setAdminUsers([]);
      setLoadingAdminUsers(false);
      return;
    }

    const adminUid = user.uid;
    if (adminInitUidRef.current !== adminUid) {
      adminInitUidRef.current = adminUid;
      adminSnapInitRef.current = false;
      prevAdminUsersRef.current = new Map();
    }
    let cancelled = false;

    if (liveSyncCount <= 0) {
      if (adminSnapInitRef.current) {
        return;
      }
      setLoadingAdminUsers(true);
      void listAllUsersForAdmin()
        .then((rows) => {
          if (cancelled) return;
          processAdminUsersRows(adminUid, rows);
        })
        .catch(() => {
          if (!cancelled) setLoadingAdminUsers(false);
        });
      return () => {
        cancelled = true;
      };
    }

    setLoadingAdminUsers(true);
    const unsub = subscribeAdminUsers(
      (rows) => {
        if (!cancelled) processAdminUsersRows(adminUid, rows);
      },
      (errMsg) => {
        if (cancelled) return;
        setLoadingAdminUsers(false);
        setAuthError(errMsg);
      }
    );

    return () => {
      cancelled = true;
      unsub();
    };
  }, [authReady, user, isAdmin, liveSyncCount, processAdminUsersRows]);

  // Passive local-only history capture (zero extra Firestore reads/writes)
  useEffect(() => {
    if (!userDoc) return;
    recordPersonalUsageSnapshot(userDoc, systemConfig.usdToBrl);
  }, [userDoc, systemConfig.usdToBrl]);

  useEffect(() => {
    if (!isAdmin || adminUsers.length === 0) return;
    recordAdminUsageSnapshots(adminUsers, systemConfig.usdToBrl);
  }, [isAdmin, adminUsers, systemConfig.usdToBrl]);

  // ---------- Convites: leitura única na abertura + Listener ao vivo somente com painel Online aberto ----------
  const inviteCheckInFlightRef = useRef<Set<string>>(new Set());

  const processMyInvitesRows = useCallback(
    (activeUid: string, invites: YukiInviteDoc[], isCancelled: () => boolean) => {
      setMyInvites(invites);
      setLoadingMyInvites(false);

      const seenKey = `${INVITE_SEEN_PREFIX}${activeUid}`;
      const seenMap = readStorageJson<Record<string, number>>(seenKey, {});
      const changedInvites: { inv: YukiInviteDoc; prevSeen: number | undefined }[] = [];

      for (const inv of invites) {
        const prevSeen = seenMap[inv.code];
        if (prevSeen === undefined) {
          if (inv.usedCount > 0) {
            changedInvites.push({ inv, prevSeen: undefined });
          } else {
            seenMap[inv.code] = 0;
          }
        } else if (inv.usedCount > prevSeen) {
          changedInvites.push({ inv, prevSeen });
        }
      }

      writeStorageJson(seenKey, seenMap);
      if (changedInvites.length === 0) return;

      void (async () => {
        const newNotifications: OnlineNotificationItem[] = [];
        const toastQueue: string[] = [];
        const latestSeenMap = readStorageJson<Record<string, number>>(seenKey, {});

        for (const { inv, prevSeen } of changedInvites) {
          if (inviteCheckInFlightRef.current.has(inv.code)) continue;
          inviteCheckInFlightRef.current.add(inv.code);
          try {
            const uses = await listInviteUses(inv.code);
            if (isCancelled()) return;

            const sortedUses = [...uses].sort(
              (a, b) => timestampToMillis(b.usedAt) - timestampToMillis(a.usedAt)
            );

            const lookbackMs = Date.now() - 72 * 60 * 60 * 1000;
            const delta =
              prevSeen === undefined
                ? sortedUses.filter((u) => timestampToMillis(u.usedAt) >= lookbackMs).slice(0, 3)
                : sortedUses.slice(0, Math.max(1, inv.usedCount - prevSeen));

            for (const u of delta) {
              if (u.uid === activeUid) continue;
              const usedMs = timestampToMillis(u.usedAt) || Date.now();
              const when = formatDateTimePtBr(u.usedAt);
              const item: OnlineNotificationItem = {
                id: `invite:${inv.code}:${u.uid}:${usedMs}`,
                kind: 'invite_used',
                title: `Convite ${inv.code} usado por ${u.displayName}`,
                detail: `${inv.label || 'Mesa Yuki'} · ${when}`,
                timestampMs: usedMs,
                read: false,
              };
              newNotifications.push(item);
              toastQueue.push(`Convite ${inv.code} usado por ${u.displayName} (${when}).`);
            }

            latestSeenMap[inv.code] = inv.usedCount;
          } catch {
            // Ignora erro pontual ao buscar usos do convite
          } finally {
            inviteCheckInFlightRef.current.delete(inv.code);
          }
        }

        if (isCancelled()) return;
        writeStorageJson(seenKey, latestSeenMap);

        if (newNotifications.length > 0) {
          appendNotifications(activeUid, newNotifications);
        }
        if (toastQueue.length === 1) {
          emitToastAlert(toastQueue[0], 'Convite resgatado no Yuki');
        } else if (toastQueue.length > 1) {
          emitToastAlert(
            `${toastQueue.length} convites foram usados recentemente. Confira em Configurações → Online.`,
            'Convites resgatados no Yuki'
          );
        }
      })();
    },
    [appendNotifications, emitToastAlert]
  );

  useEffect(() => {
    if (!authReady || !user || !isApproved) {
      invitesInitUidRef.current = null;
      setMyInvites([]);
      setLoadingMyInvites(false);
      return;
    }

    const activeUid = user.uid;
    const firstBootForUid = invitesInitUidRef.current !== activeUid;
    invitesInitUidRef.current = activeUid;
    let cancelled = false;

    if (liveSyncCount <= 0) {
      if (!firstBootForUid) {
        return;
      }
      setLoadingMyInvites(true);
      void listMyInvites(activeUid, isAdmin)
        .then((invites) => {
          if (!cancelled) processMyInvitesRows(activeUid, invites, () => cancelled);
        })
        .catch(() => {
          if (!cancelled) setLoadingMyInvites(false);
        });
      return () => {
        cancelled = true;
      };
    }

    setLoadingMyInvites(true);
    const unsub = subscribeMyInvites(
      activeUid,
      isAdmin,
      (invites) => {
        if (!cancelled) processMyInvitesRows(activeUid, invites, () => cancelled);
      },
      (errMsg) => {
        if (cancelled) return;
        setLoadingMyInvites(false);
        setAuthError(errMsg);
      }
    );

    return () => {
      cancelled = true;
      unsub();
    };
  }, [authReady, user, isApproved, isAdmin, liveSyncCount, processMyInvitesRows]);

  const refreshAdminUsers = useCallback(async () => {
    if (!user || !isAdmin) return;
    setLoadingAdminUsers(true);
    try {
      const rows = await listAllUsersForAdmin();
      setAdminUsers(rows);
    } catch (err) {
      setAuthError(formatFriendlyFirebaseError(err));
    } finally {
      setLoadingAdminUsers(false);
    }
  }, [user, isAdmin]);

  const refreshMyInvites = useCallback(async () => {
    if (!user || !isApproved) return;
    setLoadingMyInvites(true);
    try {
      const rows = await listMyInvites(user.uid, isAdmin);
      setMyInvites(rows);
    } catch (err) {
      setAuthError(formatFriendlyFirebaseError(err));
    } finally {
      setLoadingMyInvites(false);
    }
  }, [user, isApproved, isAdmin]);

  const markNotificationRead = useCallback(
    (id: string) => {
      if (!user) return;
      setOnlineNotifications((prev) => {
        const next = prev.map((n) => (n.id === id ? { ...n, read: true } : n));
        writeStorageJson(`${NOTIFICATIONS_STORAGE_PREFIX}${user.uid}`, next);
        return next;
      });
    },
    [user]
  );

  const markAllNotificationsRead = useCallback(() => {
    if (!user) return;
    setOnlineNotifications((prev) => {
      const next = prev.map((n) => ({ ...n, read: true }));
      writeStorageJson(`${NOTIFICATIONS_STORAGE_PREFIX}${user.uid}`, next);
      return next;
    });
  }, [user]);

  const clearNotifications = useCallback(() => {
    if (!user) return;
    setOnlineNotifications([]);
    writeStorageJson(`${NOTIFICATIONS_STORAGE_PREFIX}${user.uid}`, []);
  }, [user]);

  const unreadNotificationsCount = useMemo(
    () => onlineNotifications.filter((n) => !n.read).length,
    [onlineNotifications]
  );

  return (
    <FirebaseContext.Provider
      value={{
        user,
        authReady,
        userDoc,
        isAdmin,
        isApproved,
        hasActivePass,
        systemConfig,
        refreshSystemConfig,
        loadingProfile,
        authError,
        adminUsers,
        loadingAdminUsers,
        myInvites,
        loadingMyInvites,
        onlineNotifications,
        unreadNotificationsCount,
        latestToastAlert,
        signInWithGoogle,
        signOutUser,
        refreshProfile,
        refreshAdminUsers,
        refreshMyInvites,
        markNotificationRead,
        markAllNotificationsRead,
        clearNotifications,
        clearAuthError: () => setAuthError(null),
        patchUserDocLocal,
        acquireOnlineLiveSync,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
};

export function useFirebase(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebase precisa estar dentro de FirebaseProvider.');
  }
  return ctx;
}
