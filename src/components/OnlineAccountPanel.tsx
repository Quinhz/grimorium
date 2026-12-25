import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  BellRing,
  Calculator,
  Check,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Gauge,
  Globe,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Shield,
  Sliders,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
  Users,
  Wallet,
} from 'lucide-react';
import { useFirebase } from '../contexts/FirebaseContext';
import { TonalSelect } from './TonalSelect';
import { UsageTrendChart } from './UsageTrendChart';
import {
  adminForceCloseRoom,
  adminSetUserStatus,
  adminUpdateUserTierAndPass,
  createInvite,
  deleteBillingEntry,
  formatDateTimePtBr,
  formatExactDateTimePtBr,
  formatFriendlyFirebaseError,
  formatRelativeTimePtBr,
  isUserPassActive,
  listBillingEntries,
  listCalibrationSummariesForAdmin,
  listInviteUses,
  listRoomsForAdmin,
  redeemInviteCode,
  removeInvite,
  saveSystemConfigDoc,
  setInviteUseStatus,
  submitAnonymousCalibrationSummary,
  timestampToMillis,
  toggleInviteActive,
  upsertBillingEntry,
  type UserAccessStatus,
  type UserTier,
  type YukiAdminRoomSummary,
  type YukiBillingEntryDoc,
  type YukiCalibrationSummaryDoc,
  type YukiInviteUseDoc,
} from '../firebase';
import { getOnlineConfigStatus } from '../utils/onlineConfig';
import {
  FREE_DAILY_READS,
  FREE_DAILY_WRITES,
  WEEKDAY_LABELS_PT,
  clearLocalCalibrationData,
  downloadTextFile,
  estimateCloudCost,
  estimateSessionSimulation,
  evaluateEconomyLevel,
  formatBrl,
  isMaintenanceDayToday,
  loadLocalCalibrationState,
  rowsToCsv,
  saveLocalCalibrationState,
  type LocalCalibrationState,
} from '../utils/quotaGovernance';
import {
  getAdminDayMap,
  getKnownAdminAccountIds,
  getPersonalDayMap,
  loadUsageHistoryStore,
  recordAdminUsageSnapshots,
  recordPersonalUsageSnapshot,
  type UsageHistoryStore,
} from '../utils/usageHistory';

interface OnlineAccountPanelProps {
  onNotify?: (msg: string) => void;
  onOpenDocs?: () => void;
  initialSection?: 'account' | 'calibration' | 'billing' | 'admin';
}

type SectionId = 'account' | 'calibration' | 'billing' | 'admin';

function statusLabel(status: UserAccessStatus): { text: string; tone: string } {
  if (status === 'approved') {
    return { text: 'Aprovado', tone: 'text-[var(--ok)] bg-[var(--ok-bg)]' };
  }
  if (status === 'blocked') {
    return { text: 'Bloqueado', tone: 'text-[var(--danger)] bg-[var(--danger-bg)]' };
  }
  return { text: 'Pendente', tone: 'text-[var(--warn)] bg-[var(--warn-bg)]' };
}

function tierLabel(tier?: UserTier, passActive?: boolean): string {
  if (tier === 'qa' && passActive) return 'Cortesia / QA';
  if (tier === 'premium' && passActive) return 'Passe Ativo';
  return 'Padrão (Gratuito)';
}

function formatBytesCompact(bytes?: number): string {
  const n = Math.max(0, Number(bytes) || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n >= 100 * 1024 ? 0 : 1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function usagePct(value: number, max: number): number {
  if (!max || max <= 0) return 0;
  return Math.min(100, Math.round((Math.max(0, value) / max) * 1000) / 10);
}

function usageBarColor(pct: number, warn = 50, high = 70, strict = 80): string {
  if (pct >= strict) return 'bg-[var(--danger)]';
  if (pct >= high) return 'bg-[var(--warn)]';
  if (pct >= warn) return 'bg-amber-400';
  return 'bg-[var(--ok)]';
}

function getBrowserNotifPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

function formatLiveNotificationDetail(item: {
  kind: 'access_request' | 'user_login' | 'invite_used';
  detail: string;
  timestampMs: number;
}): string {
  if (!item.timestampMs) return item.detail;
  const liveDate = formatDateTimePtBr(item.timestampMs);
  if (item.kind === 'user_login') {
    return `Entrou em ${liveDate}`;
  }
  if (item.kind === 'access_request' && item.detail.startsWith('Pedido em ')) {
    return `Pedido em ${liveDate}`;
  }
  if (item.kind === 'access_request' && item.detail.includes('Última tentativa:')) {
    return item.detail.replace(
      /(Última tentativa:\s*)(?:Hoje|Ontem)\s*·\s*\d{2}:\d{2}/i,
      `$1${liveDate}`
    );
  }
  if (/^(?:Hoje|Ontem)\s*·\s*\d{2}:\d{2}$/i.test(item.detail.trim())) {
    return liveDate;
  }
  return item.detail.replace(
    /((?:em|às)\s+)(?:Hoje|Ontem)\s*·\s*\d{2}:\d{2}/i,
    `$1${liveDate}`
  );
}

export const OnlineAccountPanel: React.FC<OnlineAccountPanelProps> = ({
  onNotify,
  onOpenDocs,
  initialSection = 'account',
}) => {
  const {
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
    myInvites: invites,
    loadingMyInvites: loadingInvites,
    onlineNotifications,
    unreadNotificationsCount,
    signInWithGoogle,
    signOutUser,
    refreshProfile,
    refreshAdminUsers,
    refreshMyInvites,
    markNotificationRead,
    markAllNotificationsRead,
    clearNotifications,
    acquireOnlineLiveSync,
  } = useFirebase();

  useEffect(() => acquireOnlineLiveSync(), [acquireOnlineLiveSync]);

  const onlineCfg = getOnlineConfigStatus();
  const [section, setSection] = useState<SectionId>(initialSection);

  const [newLabel, setNewLabel] = useState('');
  const [newMaxUses, setNewMaxUses] = useState(5);
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [expandedInvite, setExpandedInvite] = useState<string | null>(null);
  const [inviteUses, setInviteUses] = useState<Record<string, YukiInviteUseDoc[]>>({});

  const [redeemCode, setRedeemCode] = useState('');
  const [redeeming, setRedeeming] = useState(false);
  const [panelError, setPanelError] = useState<string | null>(null);
  const [browserPerm, setBrowserPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    getBrowserNotifPermission()
  );

  // Calibration state (100% local + opt-in)
  const [calState, setCalState] = useState<LocalCalibrationState>(() =>
    loadLocalCalibrationState()
  );
  const [showPrivacyDoc, setShowPrivacyDoc] = useState(false);
  const [syncingCal, setSyncingCal] = useState(false);
  const [adminCalRows, setAdminCalRows] = useState<YukiCalibrationSummaryDoc[]>([]);

  // Billing state
  const [billingRows, setBillingRows] = useState<YukiBillingEntryDoc[]>([]);
  const [loadingBilling, setLoadingBilling] = useState(false);
  const [bilOwnerUid, setBilOwnerUid] = useState('');
  const [bilOwnerLabel, setBilOwnerLabel] = useState('');
  const [bilRoomId, setBilRoomId] = useState('');
  const [bilKind, setBilKind] = useState<'session_pass' | 'monthly' | 'qa_free'>('session_pass');
  const [bilFreeTier, setBilFreeTier] = useState(true);
  const [bilWrites, setBilWrites] = useState(1200);
  const [bilReads, setBilReads] = useState(3500);
  const [bilPaidBrl, setBilPaidBrl] = useState(0);
  const [bilNote, setBilNote] = useState('');

  // Dev calculator sliders
  const [calcPlayers, setCalcPlayers] = useState(5);
  const [calcHours, setCalcHours] = useState(4);
  const [calcProfile, setCalcProfile] = useState<'light' | 'moderate' | 'heavy'>('moderate');
  const [calcMargin, setCalcMargin] = useState(35);

  // Admin rooms, tabs & config
  const [adminTab, setAdminTab] = useState<'overview' | 'rooms' | 'accounts'>('overview');
  const [selectedAdminUserUid, setSelectedAdminUserUid] = useState<string | null>(null);
  const [selectedAdminRoomId, setSelectedAdminRoomId] = useState<string | null>(null);
  const [detailReturn, setDetailReturn] = useState<{
    tab: 'rooms' | 'accounts';
    userUid?: string | null;
    roomId?: string | null;
    label: string;
  } | null>(null);
  const [adminRooms, setAdminRooms] = useState<YukiAdminRoomSummary[]>([]);
  const [adminRoomSearch, setAdminRoomSearch] = useState('');
  const [adminRoomFilter, setAdminRoomFilter] = useState<
    'all' | 'active' | 'closed' | 'public' | 'private' | 'locked'
  >('all');
  const [adminRoomSort, setAdminRoomSort] = useState<
    'updated' | 'created' | 'members' | 'name'
  >('updated');
  const [adminUserFilter, setAdminUserFilter] = useState('');
  const [adminTierFilter, setAdminTierFilter] = useState<
    'all' | 'pending' | 'approved' | 'pass' | 'blocked'
  >('all');
  const [adminUserSort, setAdminUserSort] = useState<
    'recent' | 'usage' | 'created' | 'name'
  >('recent');
  const [slotInputs, setSlotInputs] = useState<Record<string, number>>({});
  const [cfgDraft, setCfgDraft] = useState(systemConfig);
  const [savingCfg, setSavingCfg] = useState(false);
  const [loadingAdminExtras, setLoadingAdminExtras] = useState(false);

  // Local usage trend history (Dia / Mês / Ano)
  const [usageStore, setUsageStore] = useState<UsageHistoryStore>(() =>
    loadUsageHistoryStore()
  );
  const [adminChartUid, setAdminChartUid] = useState<string>('all');

  useEffect(() => {
    if (!userDoc) return;
    setUsageStore(recordPersonalUsageSnapshot(userDoc, systemConfig.usdToBrl));
  }, [userDoc, systemConfig.usdToBrl]);

  useEffect(() => {
    if (!isAdmin || adminUsers.length === 0) return;
    setUsageStore(recordAdminUsageSnapshots(adminUsers, systemConfig.usdToBrl));
  }, [isAdmin, adminUsers, systemConfig.usdToBrl]);

  const personalUsageDayMap = useMemo(
    () => (userDoc ? getPersonalDayMap(usageStore, userDoc.uid) : {}),
    [usageStore, userDoc]
  );

  const adminUsageDayMap = useMemo(
    () => getAdminDayMap(usageStore, adminChartUid),
    [usageStore, adminChartUid]
  );

  const adminChartAccounts = useMemo(
    () => getKnownAdminAccountIds(usageStore, adminUsers),
    [usageStore, adminUsers]
  );

  const selectedAdminUser = useMemo(
    () =>
      selectedAdminUserUid
        ? adminUsers.find((u) => u.uid === selectedAdminUserUid) || null
        : null,
    [adminUsers, selectedAdminUserUid]
  );

  const selectedAdminRoom = useMemo(
    () =>
      selectedAdminRoomId
        ? adminRooms.find((r) => r.id === selectedAdminRoomId) || null
        : null,
    [adminRooms, selectedAdminRoomId]
  );

  const roomsByHostUid = useMemo(() => {
    const map = new Map<string, YukiAdminRoomSummary[]>();
    for (const r of adminRooms) {
      const list = map.get(r.hostUid);
      if (list) list.push(r);
      else map.set(r.hostUid, [r]);
    }
    return map;
  }, [adminRooms]);

  const openAdminAccountDetail = (uid: string, fromRoom?: YukiAdminRoomSummary) => {
    if (fromRoom) {
      setDetailReturn({
        tab: 'rooms',
        roomId: fromRoom.id,
        label: `Voltar para ${fromRoom.name}`,
      });
    } else {
      setDetailReturn(null);
    }
    setSelectedAdminRoomId(null);
    setSelectedAdminUserUid(uid);
    setAdminTab('accounts');
  };

  const openAdminRoomDetail = (roomId: string, fromUser?: { uid: string; displayName: string }) => {
    if (fromUser) {
      setDetailReturn({
        tab: 'accounts',
        userUid: fromUser.uid,
        label: `Voltar para ${fromUser.displayName}`,
      });
    } else {
      setDetailReturn(null);
    }
    setSelectedAdminUserUid(null);
    setSelectedAdminRoomId(roomId);
    setAdminTab('rooms');
  };

  const handleAdminDetailBack = (fallbackTab: 'rooms' | 'accounts') => {
    if (detailReturn) {
      const target = detailReturn;
      setDetailReturn(null);
      setAdminTab(target.tab);
      setSelectedAdminUserUid(target.userUid ?? null);
      setSelectedAdminRoomId(target.roomId ?? null);
      return;
    }
    if (fallbackTab === 'rooms') setSelectedAdminRoomId(null);
    else setSelectedAdminUserUid(null);
  };

  useEffect(() => {
    setCfgDraft(systemConfig);
  }, [systemConfig]);

  useEffect(() => {
    if (!expandedInvite || !user || !isApproved) return;
    const inv = invites.find((i) => i.code === expandedInvite);
    if (!inv) return;
    let active = true;
    void listInviteUses(expandedInvite)
      .then((rows) => {
        if (!active) return;
        const sorted = [...rows].sort(
          (a, b) => timestampToMillis(b.usedAt) - timestampToMillis(a.usedAt)
        );
        setInviteUses((prev) => ({ ...prev, [expandedInvite]: sorted }));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [expandedInvite, invites, user, isApproved]);

  const loadBilling = async () => {
    if (!user) return;
    setLoadingBilling(true);
    try {
      const rows = await listBillingEntries(user.uid, isAdmin);
      setBillingRows(rows);
    } finally {
      setLoadingBilling(false);
    }
  };

  const loadAdminExtras = async () => {
    if (!isAdmin) return;
    setLoadingAdminExtras(true);
    try {
      const [rooms, cal] = await Promise.all([
        listRoomsForAdmin(),
        listCalibrationSummariesForAdmin(),
      ]);
      setAdminRooms(rooms);
      setAdminCalRows(cal);
    } finally {
      setLoadingAdminExtras(false);
    }
  };

  useEffect(() => {
    if (!user) return;
    if (section === 'billing') {
      void loadBilling();
      if (isAdmin) void loadAdminExtras();
    } else if (section === 'admin' && isAdmin) {
      void loadAdminExtras();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section, user?.uid, isAdmin]);

  // Flush pending offline calibration summary discreetly when back online
  const flushPendingCalibration = async () => {
    if (syncingCal || calState.consent !== 'granted' || calState.pendingUpload.length === 0) return;
    if (!navigator.onLine || !user || !isApproved) return;
    setSyncingCal(true);
    try {
      const nextPending = [...calState.pendingUpload];
      const uploadedIds = new Set<string>();
      for (const rec of calState.pendingUpload) {
        await submitAnonymousCalibrationSummary({
          id: rec.id,
          durationMin: rec.durationMin,
          playerCount: rec.playerCount,
          packetsCount: rec.packetsCount,
          estimatedWrites: rec.estimatedWrites,
          estimatedReads: rec.estimatedReads,
          mediaBytes: rec.mediaBytes,
          mediaProfile: rec.mediaProfile,
        });
        uploadedIds.add(rec.id);
        nextPending.shift();
      }
      const nextState: LocalCalibrationState = {
        ...calState,
        pendingUpload: nextPending,
        records: calState.records.map((r) =>
          uploadedIds.has(r.id) ? { ...r, sentToCloud: true } : r
        ),
      };
      setCalState(nextState);
      saveLocalCalibrationState(nextState);
      onNotify?.('Resumo anônimo de uso sincronizado.');
    } catch {
      // Keep locally queued until online again
    } finally {
      setSyncingCal(false);
    }
  };

  useEffect(() => {
    const onOnline = () => void flushPendingCalibration();
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calState.pendingUpload.length, calState.consent, user?.uid, isApproved]);

  const myEconomy = useMemo(
    () =>
      evaluateEconomyLevel({
        packetsToday: userDoc?.packetsToday ?? 0,
        dailyLimit: onlineCfg.dailyPacketLimit,
        hasActivePass,
        isOnlineTransport: true,
        config: systemConfig,
      }),
    [userDoc?.packetsToday, onlineCfg.dailyPacketLimit, hasActivePass, systemConfig]
  );

  const myCostToday = useMemo(
    () =>
      estimateCloudCost({
        writes: userDoc?.writesToday ?? userDoc?.packetsToday ?? 0,
        reads: userDoc?.readsToday ?? (userDoc?.packetsToday ?? 0) * 2,
        usdToBrl: systemConfig.usdToBrl,
      }),
    [userDoc?.writesToday, userDoc?.readsToday, userDoc?.packetsToday, systemConfig.usdToBrl]
  );

  const calcResult = useMemo(
    () =>
      estimateSessionSimulation({
        players: calcPlayers,
        durationHours: calcHours,
        mediaProfile: calcProfile,
        usdToBrl: systemConfig.usdToBrl,
        safetyMarginPct: calcMargin,
      }),
    [calcPlayers, calcHours, calcProfile, systemConfig.usdToBrl, calcMargin]
  );

  const adminTotals = useMemo(() => {
    let writes = 0;
    let reads = 0;
    let packets = 0;
    let mediaBytes = 0;
    let pendingCount = 0;
    let approvedCount = 0;
    let passCount = 0;
    let blockedCount = 0;
    for (const u of adminUsers) {
      writes += Number(u.writesToday ?? u.packetsToday) || 0;
      reads += Number(u.readsToday ?? 0) || 0;
      packets += Number(u.packetsToday) || 0;
      mediaBytes += Number(u.mediaBytesToday ?? 0) || 0;
      if (u.status === 'pending') pendingCount += 1;
      else if (u.status === 'blocked') blockedCount += 1;
      else if (isUserPassActive(u)) passCount += 1;
      else approvedCount += 1;
    }
    const activeRoomsCount = adminRooms.filter((r) => r.active).length;
    const closedRoomsCount = adminRooms.length - activeRoomsCount;
    return {
      writes,
      reads,
      packets,
      mediaBytes,
      totalUsers: adminUsers.length,
      pendingCount,
      approvedCount,
      passCount,
      blockedCount,
      activeRoomsCount,
      closedRoomsCount,
    };
  }, [adminUsers, adminRooms]);

  const userNameByUid = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of adminUsers) {
      map.set(u.uid, u.displayName);
    }
    return map;
  }, [adminUsers]);

  const filteredAdminRooms = useMemo(() => {
    const q = adminRoomSearch.trim().toLowerCase();
    const list = adminRooms.filter((r) => {
      if (adminRoomFilter === 'active' && !r.active) return false;
      if (adminRoomFilter === 'closed' && r.active) return false;
      if (adminRoomFilter === 'public' && r.visibility !== 'public') return false;
      if (adminRoomFilter === 'private' && r.visibility === 'public') return false;
      if (adminRoomFilter === 'locked' && !r.locked) return false;
      if (q) {
        const hostName = (r.hostDisplayName || userNameByUid.get(r.hostUid) || '').toLowerCase();
        const match =
          r.name.toLowerCase().includes(q) ||
          r.id.toLowerCase().includes(q) ||
          hostName.includes(q) ||
          r.hostUid.toLowerCase().includes(q) ||
          (r.campaignLabel || '').toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
    return [...list].sort((a, b) => {
      if (adminRoomSort === 'created') {
        return timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt);
      }
      if (adminRoomSort === 'members') {
        return (b.memberCount || 0) - (a.memberCount || 0);
      }
      if (adminRoomSort === 'name') {
        return a.name.localeCompare(b.name, 'pt-BR');
      }
      return timestampToMillis(b.updatedAt) - timestampToMillis(a.updatedAt);
    });
  }, [adminRooms, adminRoomSearch, adminRoomFilter, adminRoomSort, userNameByUid]);

  const filteredAdminUsers = useMemo(() => {
    const q = adminUserFilter.trim().toLowerCase();
    const list = adminUsers.filter((u) => {
      if (q) {
        const match =
          u.displayName.toLowerCase().includes(q) ||
          u.uid.toLowerCase().includes(q) ||
          (u.invitedByCode || '').toLowerCase().includes(q);
        if (!match) return false;
      }
      if (adminTierFilter === 'pending') return u.status === 'pending';
      if (adminTierFilter === 'blocked') return u.status === 'blocked';
      if (adminTierFilter === 'approved') return u.status === 'approved' && !isUserPassActive(u);
      if (adminTierFilter === 'pass') return isUserPassActive(u);
      return true;
    });
    return [...list].sort((a, b) => {
      if (adminUserSort === 'usage') {
        const scoreA = (a.writesToday ?? 0) + (a.readsToday ?? 0);
        const scoreB = (b.writesToday ?? 0) + (b.readsToday ?? 0);
        return scoreB - scoreA;
      }
      if (adminUserSort === 'created') {
        return timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt);
      }
      if (adminUserSort === 'name') {
        return a.displayName.localeCompare(b.displayName, 'pt-BR');
      }
      return (
        timestampToMillis(b.updatedAt || b.createdAt) -
        timestampToMillis(a.updatedAt || a.createdAt)
      );
    });
  }, [adminUsers, adminUserFilter, adminTierFilter, adminUserSort]);

  const handleRequestBrowserNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const result = await Notification.requestPermission();
      setBrowserPerm(result);
      onNotify?.(
        result === 'granted'
          ? 'Alertas do navegador ativados.'
          : 'Alertas bloqueados nas permissões do navegador.'
      );
    } catch {
      onNotify?.('Não foi possível solicitar permissão de notificação.');
    }
  };

  const handleCreateInvite = async () => {
    if (!user || creatingInvite) return;
    setCreatingInvite(true);
    setPanelError(null);
    try {
      const created = await createInvite({
        ownerUid: user.uid,
        label: newLabel || 'Mesa Yuki',
        maxUses: newMaxUses,
        daysValid: 7,
      });
      setNewLabel('');
      onNotify?.(`Convite ${created.code} criado.`);
    } catch (err) {
      setPanelError(formatFriendlyFirebaseError(err));
    } finally {
      setCreatingInvite(false);
    }
  };

  const handleCopy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      onNotify?.(`Código ${code} copiado.`);
      window.setTimeout(() => setCopiedCode(null), 1600);
    } catch {
      onNotify?.('Copie o código manualmente.');
    }
  };

  const handleToggleUses = async (code: string) => {
    if (expandedInvite === code) {
      setExpandedInvite(null);
      return;
    }
    setExpandedInvite(code);
    try {
      const rows = await listInviteUses(code);
      const sorted = [...rows].sort(
        (a, b) => timestampToMillis(b.usedAt) - timestampToMillis(a.usedAt)
      );
      setInviteUses((prev) => ({ ...prev, [code]: sorted }));
    } catch (err) {
      setPanelError(formatFriendlyFirebaseError(err));
    }
  };

  const handleRedeem = async () => {
    if (!user || !redeemCode.trim() || redeeming) return;
    setRedeeming(true);
    setPanelError(null);
    try {
      await redeemInviteCode(user, redeemCode);
      setRedeemCode('');
      onNotify?.('Convite registrado. Aguarde a aprovação do administrador.');
      await refreshProfile();
    } catch (err) {
      setPanelError(formatFriendlyFirebaseError(err));
    } finally {
      setRedeeming(false);
    }
  };

  const handleGrantPass = async (
    targetUid: string,
    targetName: string,
    tier: UserTier,
    hours: number | null
  ) => {
    try {
      const untilMs = hours && hours > 0 ? Date.now() + hours * 60 * 60 * 1000 : null;
      const slots = slotInputs[targetUid];
      await adminUpdateUserTierAndPass({
        targetUid,
        tier,
        premiumUntilMs: untilMs,
        maxRoomSlots: slots,
      });
      onNotify?.(
        tier === 'approved'
          ? `${targetName} voltou para o plano padrão.`
          : `${targetName}: ${tier === 'qa' ? 'Cortesia/QA' : 'Passe'} atualizado.`
      );
      await refreshAdminUsers();
    } catch (err) {
      setPanelError(formatFriendlyFirebaseError(err));
    }
  };

  const handleSaveUserSlots = async (
    targetUid: string,
    targetName: string,
    currentTier: UserTier | undefined,
    currentPremiumUntil: unknown
  ) => {
    try {
      const slots = slotInputs[targetUid];
      if (typeof slots !== 'number') return;
      const ms = timestampToMillis(currentPremiumUntil);
      await adminUpdateUserTierAndPass({
        targetUid,
        tier: currentTier || 'approved',
        premiumUntilMs: ms > 0 ? ms : null,
        maxRoomSlots: slots,
      });
      onNotify?.(`Teto de vagas de ${targetName} salvo em ${slots}.`);
      await refreshAdminUsers();
    } catch (err) {
      setPanelError(formatFriendlyFirebaseError(err));
    }
  };

  const handleAddBillingEntry = async () => {
    if (!isAdmin || !bilOwnerUid.trim()) return;
    try {
      const est = estimateCloudCost({
        writes: bilWrites,
        reads: bilReads,
        usdToBrl: systemConfig.usdToBrl,
        withinFreeQuota: bilFreeTier,
      });
      await upsertBillingEntry({
        ownerUid: bilOwnerUid.trim(),
        ownerLabel: bilOwnerLabel.trim() || 'Sessão',
        roomId: bilRoomId.trim().toUpperCase(),
        kind: bilKind,
        freeTierOnly: bilFreeTier,
        estimatedWrites: bilWrites,
        estimatedReads: bilReads,
        estimatedCostBrl: est.billedBrl,
        paidAmountBrl: bilPaidBrl,
        note: bilNote,
        isNew: true,
      });
      setBilRoomId('');
      setBilPaidBrl(0);
      setBilNote('');
      onNotify?.('Registro financeiro salvo.');
      await loadBilling();
    } catch (err) {
      setPanelError(formatFriendlyFirebaseError(err));
    }
  };

  const handleExportBilling = (format: 'csv' | 'json') => {
    if (billingRows.length === 0) {
      onNotify?.('Nenhum registro financeiro para exportar.');
      return;
    }
    const flat = billingRows.map((r) => ({
      id: r.id,
      conta: r.ownerLabel,
      uid: r.ownerUid,
      sala: r.roomId || '',
      tipo: r.kind,
      cotaGratuita: r.freeTierOnly ? 'sim' : 'nao',
      escritas: r.estimatedWrites,
      leituras: r.estimatedReads,
      custoEstimadoBRL: r.estimatedCostBrl,
      valorPagoBRL: r.paidAmountBrl,
      sobraBRL: r.remainingBrl,
      nota: r.note || '',
    }));
    if (format === 'json') {
      downloadTextFile('yuki-financeiro.json', JSON.stringify(flat, null, 2), 'application/json');
    } else {
      downloadTextFile('yuki-financeiro.csv', rowsToCsv(flat), 'text/csv;charset=utf-8');
    }
    onNotify?.(`Exportado em ${format.toUpperCase()}.`);
  };

  const handleExportAdminReport = (format: 'csv' | 'json') => {
    const flat = adminUsers.map((u) => ({
      uid: u.uid,
      nome: u.displayName,
      status: u.status,
      cargo: u.role,
      nivel: u.tier || 'approved',
      passeAtivo: isUserPassActive(u) ? 'sim' : 'nao',
      validadePasse: u.premiumUntil ? formatExactDateTimePtBr(u.premiumUntil) : '',
      vagasMax: u.maxRoomSlots ?? 8,
      convite: u.invitedByCode || '',
      pacotesHoje: u.packetsToday,
      escritasHoje: u.writesToday ?? 0,
      leiturasHoje: u.readsToday ?? 0,
      midiaBytesHoje: u.mediaBytesToday ?? 0,
      dia: u.quotaDay,
      criadaEm: formatExactDateTimePtBr(u.createdAt),
      ultimoAcesso: formatExactDateTimePtBr(u.updatedAt || u.createdAt),
    }));
    if (format === 'json') {
      downloadTextFile('yuki-contas.json', JSON.stringify(flat, null, 2), 'application/json');
    } else {
      downloadTextFile('yuki-contas.csv', rowsToCsv(flat), 'text/csv;charset=utf-8');
    }
    onNotify?.(`Relatório de contas exportado (${format.toUpperCase()}).`);
  };

  const handleExportRoomsReport = (format: 'csv' | 'json') => {
    const flat = adminRooms.map((r) => ({
      id: r.id,
      nome: r.name,
      campanha: r.campaignLabel || '',
      mestre: r.hostDisplayName || userNameByUid.get(r.hostUid) || '',
      hostUid: r.hostUid,
      ativa: r.active ? 'sim' : 'nao',
      visibilidade: r.visibility === 'public' ? 'publica' : 'privada',
      trancada: r.locked ? 'sim' : 'nao',
      modo: r.mode === 'max' ? 'max' : 'economia',
      membros: r.memberCount,
      maxMembros: r.maxMembers,
      criadaEm: formatExactDateTimePtBr(r.createdAt),
      ultimaAtividade: formatExactDateTimePtBr(r.updatedAt),
    }));
    if (format === 'json') {
      downloadTextFile('yuki-mesas.json', JSON.stringify(flat, null, 2), 'application/json');
    } else {
      downloadTextFile('yuki-mesas.csv', rowsToCsv(flat), 'text/csv;charset=utf-8');
    }
    onNotify?.(`Relatório de mesas exportado (${format.toUpperCase()}).`);
  };

  const handleSaveConfig = async () => {
    if (!isAdmin || savingCfg) return;
    setSavingCfg(true);
    try {
      await saveSystemConfigDoc(cfgDraft);
      await refreshSystemConfig();
      onNotify?.('Configurações de manutenção e economia salvas.');
    } catch (err) {
      setPanelError(formatFriendlyFirebaseError(err));
    } finally {
      setSavingCfg(false);
    }
  };

  const displayError = panelError || authError;
  const maintenanceToday = isMaintenanceDayToday(systemConfig);

  return (
    <div className="space-y-4">
      {/* Sub-navigation bar (clean, uncluttered, no outlines) */}
      {user && (
        <div className="flex flex-wrap gap-1 rounded-xl bg-[var(--bg-subtle)] p-1">
          {(
            [
              { id: 'account', label: 'Conta e Uso', show: true },
              { id: 'calibration', label: 'Calibração', show: isApproved },
              { id: 'billing', label: 'Financeiro', show: true },
              { id: 'admin', label: 'Admin', show: isAdmin },
            ] as const
          )
            .filter((t) => t.show)
            .map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSection(t.id)}
                className={`flex-1 min-w-[84px] rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  section === t.id
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {t.label}
              </button>
            ))}
        </div>
      )}

      {/* Non-blocking offline calibration sync progress */}
      {syncingCal && (
        <div className="yuki-reveal rounded-xl bg-[var(--bg-subtle)] px-3.5 py-2.5 space-y-2 text-[11px] text-[var(--text-secondary)]">
          <div className="flex items-center justify-between gap-2">
            <span>Sincronizando resumo de uso pendente. Evite fechar o app até concluir.</span>
            <span className="yuki-dots shrink-0" aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
          </div>
          <div className="yuki-load-track" aria-hidden="true">
            <div className="yuki-load-bar" />
          </div>
        </div>
      )}

      {maintenanceToday && (
        <div className="rounded-xl bg-[var(--warn-bg)] px-3.5 py-2.5 text-[11px] text-[var(--warn)]">
          Hoje ({WEEKDAY_LABELS_PT[systemConfig.maintenanceWeekday]}) é o dia semanal de manutenção programada.{' '}
          {systemConfig.maintenanceNote || 'Pode haver limpeza de mídias antigas.'} Você ainda pode jogar normalmente.
        </div>
      )}

      {displayError && (
        <div className="rounded-xl bg-[var(--danger-bg)] px-3.5 py-2.5 text-[11px] text-[var(--danger)] break-words">
          {displayError}
        </div>
      )}

      {!authReady ? (
        <div className="rounded-xl bg-[var(--bg-subtle)] p-5 text-center space-y-2.5 text-xs text-[var(--text-muted)]">
          <div className="inline-flex items-center gap-2">
            <span>Verificando sessão</span>
            <span className="yuki-dots" aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
          </div>
          <div className="mx-auto max-w-[180px] yuki-load-track" aria-hidden="true">
            <div className="yuki-load-bar" />
          </div>
        </div>
      ) : !user ? (
        <section className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-3">
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            Entre com sua conta Google para gerenciar acesso, convites e a Mesa Online.
            Suas fichas, PDFs e conversas locais continuam no seu navegador.
          </p>
          <button
            type="button"
            onClick={() => void signInWithGoogle()}
            className="w-full rounded-lg bg-[var(--accent)] px-4 py-2.5 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
          >
            Entrar com Google
          </button>
        </section>
      ) : (
        <>
          {/* -------------------- SEÇÃO: CONTA E USO -------------------- */}
          {section === 'account' && (
            <div className="space-y-4">
              <section className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {user.photoURL ? (
                      <img
                        src={user.photoURL}
                        alt={user.displayName || 'Avatar'}
                        className="h-10 w-10 shrink-0 rounded-xl object-cover"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-primary)]">
                        {(user.displayName || user.email || 'U').slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-[var(--text-primary)]">
                        {user.displayName || 'Conta Google'}
                      </div>
                      <div className="truncate font-mono-num text-[11px] text-[var(--text-secondary)]">
                        {user.email}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void signOutUser()}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--danger)] transition-colors"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sair
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {isAdmin && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-[var(--accent)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-fg)]">
                      <Shield className="h-3 w-3" />
                      Dev / Admin
                    </span>
                  )}
                  {userDoc && (
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                        statusLabel(userDoc.status).tone
                      }`}
                    >
                      {statusLabel(userDoc.status).text}
                    </span>
                  )}
                  {userDoc && (
                    <span className="rounded-md bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                      {tierLabel(userDoc.tier, hasActivePass)}
                    </span>
                  )}
                  {loadingProfile && (
                    <span className="text-[11px] text-[var(--text-muted)]">Sincronizando...</span>
                  )}
                </div>

                {userDoc && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[var(--text-secondary)]">
                        Uso diário (Mesa Online)
                      </span>
                      <span className="font-mono-num text-[var(--text-primary)]">
                        {userDoc.packetsToday} / {onlineCfg.dailyPacketLimit} pacotes ({myEconomy.usagePct}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface)]">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.min(100, myEconomy.usagePct)}%`,
                          backgroundColor:
                            myEconomy.level >= 3
                              ? 'var(--danger)'
                              : myEconomy.level >= 1
                              ? 'var(--warn)'
                              : 'var(--ok)',
                        }}
                      />
                    </div>
                    <div className="flex flex-wrap justify-between gap-2 font-mono-num text-[10px] text-[var(--text-muted)]">
                      <span>
                        Custo real hoje:{' '}
                        {myCostToday.freeTierCovered
                          ? 'R$ 0,00 (cota gratuita)'
                          : formatBrl(myCostToday.billedBrl)}
                      </span>
                      <span>
                        {userDoc.premiumUntil
                          ? `Passe até ${formatDateTimePtBr(userDoc.premiumUntil)}`
                          : `Último acesso: ${formatDateTimePtBr(userDoc.updatedAt || userDoc.createdAt)}`}
                      </span>
                    </div>
                  </div>
                )}

                {myEconomy.message && (
                  <div
                    className={`rounded-lg px-3 py-2 text-[11px] ${
                      myEconomy.level >= 3
                        ? 'bg-[var(--danger-bg)] text-[var(--danger)]'
                        : 'bg-[var(--warn-bg)] text-[var(--warn)]'
                    }`}
                  >
                    {myEconomy.message}
                  </div>
                )}
              </section>

              {userDoc && (
                <UsageTrendChart
                  variant="card"
                  title="Seu consumo ao longo do tempo"
                  subtitle="Acompanhe seus pacotes, leituras, escritas e custo estimado salvos neste navegador."
                  dayMap={personalUsageDayMap}
                  defaultMetric="packets"
                  exportScope={`conta_${userDoc.uid.slice(0, 6)}`}
                />
              )}

              {/* Notificações */}
              {(isAdmin || isApproved) && (
                <section className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Bell className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                      <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                        Notificações
                      </h3>
                      {unreadNotificationsCount > 0 && (
                        <span className="font-mono-num text-[10px] font-semibold text-[var(--accent)]">
                          · {unreadNotificationsCount} {unreadNotificationsCount === 1 ? 'nova' : 'novas'}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {browserPerm === 'default' && (
                        <button
                          type="button"
                          onClick={() => void handleRequestBrowserNotifications()}
                          className="inline-flex items-center gap-1 rounded-md bg-[var(--bg-surface)] px-2 py-1 text-[10px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        >
                          <BellRing className="h-3 w-3" />
                          Ativar alertas
                        </button>
                      )}
                      {unreadNotificationsCount > 0 && (
                        <button
                          type="button"
                          onClick={markAllNotificationsRead}
                          className="rounded-md bg-[var(--bg-surface)] px-2 py-1 text-[10px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        >
                          Marcar lidas
                        </button>
                      )}
                      {onlineNotifications.length > 0 && (
                        <button
                          type="button"
                          onClick={clearNotifications}
                          className="rounded-md px-2 py-1 text-[10px] font-medium text-[var(--text-muted)] hover:text-[var(--danger)]"
                        >
                          Limpar
                        </button>
                      )}
                    </div>
                  </div>
                  {onlineNotifications.length === 0 ? (
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isAdmin
                        ? 'Nenhum pedido, acesso ou resgate recente.'
                        : 'Você será avisado aqui quando alguém usar um convite seu.'}
                    </p>
                  ) : (
                    <div className="max-h-48 space-y-1.5 overflow-y-auto pr-0.5">
                      {onlineNotifications.map((item) => {
                        const Icon =
                          item.kind === 'access_request'
                            ? UserPlus
                            : item.kind === 'invite_used'
                            ? KeyRound
                            : LogIn;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => markNotificationRead(item.id)}
                            className={`flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
                              item.read
                                ? 'bg-[var(--bg-surface)]/55 opacity-75 hover:opacity-100'
                                : 'bg-[var(--bg-surface)]'
                            }`}
                          >
                            <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" />
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-[11px] font-medium text-[var(--text-primary)]">
                                {item.title}
                              </div>
                              <div className="font-mono-num text-[10px] text-[var(--text-secondary)]">
                                {formatLiveNotificationDetail(item)}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}

              {/* Resgate de convite para pendentes */}
              {!isApproved && userDoc?.status !== 'blocked' && (
                <section className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                    <KeyRound className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                    Resgatar código de convite
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Sua conta está aguardando liberação. Assim que o administrador aprovar, esta tela atualizará automaticamente.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={redeemCode}
                      onChange={(e) => setRedeemCode(e.target.value.toUpperCase())}
                      placeholder="YK-XXXXXX"
                      maxLength={32}
                      className="font-mono-num min-w-[140px] flex-1 rounded-lg bg-[var(--bg-surface)] px-3 py-2 text-xs"
                    />
                    <button
                      type="button"
                      disabled={redeeming || !redeemCode.trim()}
                      onClick={() => void handleRedeem()}
                      className="shrink-0 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-[var(--accent-fg)] disabled:opacity-45"
                    >
                      {redeeming ? '...' : 'Resgatar'}
                    </button>
                  </div>
                </section>
              )}

              {/* Convites */}
              {isApproved && (
                <section className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                      Convites limitados
                    </h3>
                    <button
                      type="button"
                      onClick={() => void refreshMyInvites()}
                      className="shrink-0 rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${loadingInvites ? 'animate-spin' : ''}`} />
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={newLabel}
                      onChange={(e) => setNewLabel(e.target.value)}
                      placeholder="Nome da mesa / grupo"
                      maxLength={60}
                      className="min-w-0 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs sm:w-auto sm:flex-1"
                    />
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={newMaxUses}
                      onChange={(e) => setNewMaxUses(Number(e.target.value) || 1)}
                      className="font-mono-num w-16 rounded-lg bg-[var(--bg-surface)] px-2 py-1.5 text-center text-xs sm:w-14"
                    />
                    <button
                      type="button"
                      disabled={creatingInvite}
                      onClick={() => void handleCreateInvite()}
                      className="inline-flex flex-1 shrink-0 items-center justify-center gap-1 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--accent-fg)] disabled:opacity-45 sm:flex-none"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Gerar
                    </button>
                  </div>
                  {invites.length === 0 ? (
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Nenhum convite criado ainda.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {invites.map((inv) => {
                        const uses = inviteUses[inv.code] || [];
                        const isExpanded = expandedInvite === inv.code;
                        return (
                          <div
                            key={inv.code}
                            className="rounded-lg bg-[var(--bg-surface)] p-2.5 space-y-2"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-mono-num text-xs font-semibold text-[var(--text-primary)]">
                                    {inv.code}
                                  </span>
                                  {!inv.active && (
                                    <span className="text-[10px] font-medium text-[var(--danger)]">
                                      pausado
                                    </span>
                                  )}
                                </div>
                                <div className="truncate text-[11px] text-[var(--text-secondary)]">
                                  {inv.label} · {inv.usedCount}/{inv.maxUses} usos
                                </div>
                              </div>
                              <div className="flex shrink-0 items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => void handleCopy(inv.code)}
                                  className="rounded-md p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                                >
                                  {copiedCode === inv.code ? (
                                    <Check className="h-3.5 w-3.5 text-[var(--ok)]" />
                                  ) : (
                                    <Copy className="h-3.5 w-3.5" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleToggleUses(inv.code)}
                                  className="rounded-md p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                                >
                                  <Users className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await toggleInviteActive(inv.code, !inv.active);
                                    void refreshMyInvites();
                                  }}
                                  className="rounded-md bg-[var(--bg-subtle)] px-2 py-1 text-[10px] font-medium text-[var(--text-secondary)]"
                                >
                                  {inv.active ? 'Pausar' : 'Ativar'}
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await removeInvite(inv.code);
                                    void refreshMyInvites();
                                  }}
                                  className="rounded-md p-1.5 text-[var(--text-muted)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger)]"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                            {isExpanded && (
                              <div className="border-t border-[var(--divider)] pt-2 space-y-1.5">
                                {uses.length === 0 ? (
                                  <div className="text-[11px] text-[var(--text-muted)]">
                                    Ninguém resgatou este convite ainda.
                                  </div>
                                ) : (
                                  uses.map((u) => (
                                    <div
                                      key={u.uid}
                                      className="flex items-center justify-between gap-2 text-[11px]"
                                    >
                                      <div className="min-w-0 flex-1 truncate text-[var(--text-primary)]">
                                        {u.displayName}{' '}
                                        {u.status === 'kicked' && (
                                          <span className="text-[var(--danger)]">(expulso)</span>
                                        )}
                                      </div>
                                      <button
                                        type="button"
                                        onClick={async () => {
                                          const next = u.status === 'kicked' ? 'active' : 'kicked';
                                          await setInviteUseStatus(inv.code, u.uid, next);
                                          const refreshed = await listInviteUses(inv.code);
                                          setInviteUses((prev) => ({ ...prev, [inv.code]: refreshed }));
                                        }}
                                        className="shrink-0 rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] text-[var(--text-secondary)]"
                                      >
                                        {u.status === 'kicked' ? 'Readmitir' : 'Expulsar'}
                                      </button>
                                    </div>
                                  ))
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}
            </div>
          )}

          {/* -------------------- SEÇÃO: CALIBRAÇÃO (OPT-IN LOCAL) -------------------- */}
          {section === 'calibration' && (
            <div className="space-y-4">
              <section className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                      Calibração de custos da Mesa Online
                    </h3>
                    <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                      Opcional e válida somente para a Mesa Online (P2P não gera custo). Os dados ajudam a aproximar o valor do custo real — podendo ficar mais barato ou mais caro.
                    </p>
                  </div>
                  <span className="shrink-0 rounded-md bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                    {calState.consent === 'unset'
                      ? 'Aguardando escolha'
                      : calState.consent === 'denied'
                      ? 'Apenas local'
                      : calState.mode === 'local_only'
                      ? 'Somente local'
                      : calState.mode === 'recalibration_suggested'
                      ? 'Recalibração sugerida'
                      : 'Calibrando'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    aria-pressed={calState.consent === 'granted'}
                    onClick={() => {
                      if (
                        calState.consent === 'granted' &&
                        calState.mode === 'calibrating' &&
                        !calState.driftReason
                      ) {
                        return;
                      }
                      const next: LocalCalibrationState = {
                        ...calState,
                        consent: 'granted',
                        mode: 'calibrating',
                        driftReason: null,
                        consecutiveDriftCount: 0,
                      };
                      setCalState(next);
                      saveLocalCalibrationState(next);
                      onNotify?.('Calibração opcional ativada.');
                    }}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                      calState.consent === 'granted'
                        ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                        : 'bg-[var(--bg-surface)] text-[var(--text-primary)]'
                    }`}
                  >
                    Autorizar envio anônimo
                  </button>
                  <button
                    type="button"
                    aria-pressed={calState.consent === 'denied'}
                    onClick={() => {
                      if (calState.consent === 'denied' && calState.pendingUpload.length === 0) {
                        return;
                      }
                      const next: LocalCalibrationState = {
                        ...calState,
                        consent: 'denied',
                        pendingUpload: [],
                      };
                      setCalState(next);
                      saveLocalCalibrationState(next);
                      onNotify?.('Calibração na nuvem recusada. Os dados permanecem só no dispositivo.');
                    }}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                      calState.consent === 'denied'
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]'
                    }`}
                  >
                    Manter só local
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowPrivacyDoc((v) => !v)}
                    className="ml-auto text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    {showPrivacyDoc ? 'Ocultar detalhes' : 'Ver mais'}
                  </button>
                </div>

                {showPrivacyDoc && (
                  <div className="rounded-lg bg-[var(--bg-surface)] p-3 space-y-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                    <p>
                      <strong className="text-[var(--text-primary)]">Anônimo vs. Vinculado:</strong>{' '}
                      o resumo de calibração enviado para média global é anônimo — leva apenas duração, número de jogadores, pacotes, escritas, leituras e bytes. Não envia e-mail, UID, nome de Mesa nem conteúdo de conversa. Já registros na aba Financeiro ficam vinculados à conta para você conferir seu próprio saldo.
                    </p>
                    <p>
                      <strong className="text-[var(--text-primary)]">Quando envia:</strong>{' '}
                      nunca durante o jogo. Apenas uma vez ao encerrar uma sessão online. Se estiver sem internet, fica salvo localmente e tenta enviar ao reconectar.
                    </p>
                    <p>
                      <strong className="text-[var(--text-primary)]">Modo local automático:</strong>{' '}
                      após cerca de 6 sessões estáveis, o app passa a rodar somente no seu dispositivo. Só volta a perguntar se houver sequência de desvios ou variação extrema acima de 30%.
                    </p>
                    {onOpenDocs && (
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={onOpenDocs}
                          className="font-medium text-[var(--text-primary)] underline underline-offset-2 hover:opacity-80"
                        >
                          Abrir documentação completa (aba Guia)
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {calState.mode === 'recalibration_suggested' && (
                  <div className="rounded-lg bg-[var(--warn-bg)] p-3 space-y-2 text-[11px] text-[var(--warn)]">
                    <p>
                      {calState.driftReason === 'extreme'
                        ? 'A última sessão variou mais de 30% em relação à média salva neste dispositivo.'
                        : 'As últimas sessões ficaram fora da margem esperada.'}{' '}
                      Deseja voltar a enviar um resumo anônimo ao fim das próximas sessões para recalibrar?
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const next: LocalCalibrationState = {
                            ...calState,
                            mode: 'calibrating',
                            driftReason: null,
                            consecutiveDriftCount: 0,
                          };
                          setCalState(next);
                          saveLocalCalibrationState(next);
                        }}
                        className="rounded-md bg-[var(--accent)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-fg)]"
                      >
                        Sim, recalibrar
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next: LocalCalibrationState = {
                            ...calState,
                            mode: 'local_only',
                            driftReason: null,
                            consecutiveDriftCount: 0,
                          };
                          setCalState(next);
                          saveLocalCalibrationState(next);
                        }}
                        className="rounded-md bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)]"
                      >
                        Continuar local
                      </button>
                    </div>
                  </div>
                )}

                {calState.pendingUpload.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--bg-surface)] px-3 py-2 text-[11px]">
                    <span className="min-w-0 flex-1 text-[var(--text-secondary)]">
                      {calState.pendingUpload.length} resumo(s) aguardando conexão para envio.
                    </span>
                    <button
                      type="button"
                      disabled={syncingCal}
                      onClick={() => void flushPendingCalibration()}
                      className="shrink-0 rounded-md bg-[var(--bg-subtle)] px-2.5 py-1 font-medium text-[var(--text-primary)]"
                    >
                      {syncingCal ? 'Enviando...' : 'Tentar enviar'}
                    </button>
                  </div>
                )}
              </section>

              <section className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                    Dados salvos neste dispositivo ({calState.records.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      const clean = clearLocalCalibrationData();
                      setCalState(clean);
                      onNotify?.('Dados locais de calibração limpos.');
                    }}
                    className="shrink-0 rounded-md px-2 py-1 text-[11px] font-medium text-[var(--danger)] hover:bg-[var(--danger-bg)]"
                  >
                    Limpar meus dados
                  </button>
                </div>
                {calState.records.length === 0 ? (
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Nenhuma sessão online registrada neste dispositivo ainda.
                  </p>
                ) : (
                  <div className="max-h-52 space-y-1.5 overflow-y-auto pr-0.5">
                    {[...calState.records].reverse().map((r) => (
                      <div
                        key={r.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--bg-surface)] px-3 py-2 font-mono-num text-[10px]"
                      >
                        <span className="text-[var(--text-primary)]">
                          {formatDateTimePtBr(r.timestamp)} · {r.durationMin} min · {r.playerCount} jog.
                        </span>
                        <span className="text-[var(--text-secondary)]">
                          {r.estimatedWrites}W / {r.estimatedReads}R · {(r.mediaBytes / 1024).toFixed(0)} KB ·{' '}
                          {r.sentToCloud ? 'enviado' : 'local'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* -------------------- SEÇÃO: FINANCEIRO (BILLING R$) -------------------- */}
          {section === 'billing' && (
            <div className="space-y-4">
              <section className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Wallet className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                    <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                      {isAdmin ? 'Financeiro (Todas as sessões)' : 'Meu consumo e saldo'}
                    </h3>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleExportBilling('csv')}
                      className="inline-flex items-center gap-1 rounded-md bg-[var(--bg-surface)] px-2 py-1 text-[10px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      <Download className="h-3 w-3" />
                      CSV
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportBilling('json')}
                      className="inline-flex items-center gap-1 rounded-md bg-[var(--bg-surface)] px-2 py-1 text-[10px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      <Download className="h-3 w-3" />
                      JSON
                    </button>
                    <button
                      type="button"
                      onClick={() => void loadBilling()}
                      className="rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface)]"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${loadingBilling ? 'animate-spin' : ''}`} />
                    </button>
                  </div>
                </div>

                <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                  Registros dentro da cota gratuita aparecem como R$ 0,00 real para não misturar uso gratuito com custo pago. Estes registros ficam vinculados à conta para transparência.
                </p>

                {billingRows.length === 0 ? (
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Nenhum registro financeiro lançado ainda.
                  </p>
                ) : (
                  <div className="max-h-60 space-y-1.5 overflow-y-auto pr-0.5">
                    {billingRows.map((row) => (
                      <div
                        key={row.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--bg-surface)] px-3 py-2 text-[11px] sm:flex-nowrap"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium text-[var(--text-primary)]">
                            {row.ownerLabel} {row.roomId ? `· ${row.roomId}` : ''}
                          </div>
                          <div className="font-mono-num break-words text-[10px] text-[var(--text-secondary)]">
                            {row.freeTierOnly ? 'Cota grátis' : 'Excedente pago'} ·{' '}
                            {row.estimatedWrites}W / {row.estimatedReads}R
                            {row.note ? ` · ${row.note}` : ''}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2 text-right font-mono-num text-[10px]">
                          <div>
                            <div className="text-[var(--text-primary)]">
                              Pago: {formatBrl(row.paidAmountBrl)}
                            </div>
                            <div className="text-[var(--text-secondary)]">
                              Custo: {formatBrl(row.estimatedCostBrl)} · Sobra:{' '}
                              <span className={row.remainingBrl >= 0 ? 'text-[var(--ok)]' : 'text-[var(--danger)]'}>
                                {formatBrl(row.remainingBrl)}
                              </span>
                            </div>
                          </div>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={async () => {
                                await deleteBillingEntry(row.id);
                                await loadBilling();
                              }}
                              className="rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {isAdmin && (
                <>
                  {/* Novo lançamento de pagamento / sobra */}
                  <section className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-3">
                    <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                      Registrar pagamento ou sessão (Dev)
                    </h3>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <TonalSelect
                        value={bilOwnerUid}
                        onChange={(uid) => {
                          setBilOwnerUid(uid);
                          const found = adminUsers.find((u) => u.uid === uid);
                          if (found) setBilOwnerLabel(found.displayName);
                        }}
                        placeholder="Selecionar conta..."
                        ariaLabel="Selecionar conta"
                        surface="surface"
                        size="sm"
                        className="w-full"
                        options={adminUsers.map((u) => ({
                          value: u.uid,
                          label: u.displayName,
                        }))}
                      />
                      <input
                        type="text"
                        value={bilRoomId}
                        onChange={(e) => setBilRoomId(e.target.value.toUpperCase())}
                        placeholder="Mesa (opcional, ex.: MK-XXXX)"
                        className="font-mono-num min-w-0 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-2 text-xs"
                      />
                      <TonalSelect
                        value={bilKind}
                        onChange={(val) =>
                          setBilKind(val as 'session_pass' | 'monthly' | 'qa_free')
                        }
                        ariaLabel="Tipo de lançamento"
                        surface="surface"
                        size="sm"
                        className="w-full"
                        options={[
                          { value: 'session_pass', label: 'Passe de Sessão (Impulso)' },
                          { value: 'monthly', label: 'Apoiador Mensal' },
                          { value: 'qa_free', label: 'Cortesia / QA' },
                        ]}
                      />
                      <input
                        type="number"
                        step="0.5"
                        value={bilPaidBrl}
                        onChange={(e) => setBilPaidBrl(Number(e.target.value) || 0)}
                        placeholder="Valor pago (R$)"
                        className="font-mono-num min-w-0 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-2 text-xs"
                      />
                      <input
                        type="number"
                        value={bilWrites}
                        onChange={(e) => setBilWrites(Number(e.target.value) || 0)}
                        placeholder="Escritas estimadas"
                        className="font-mono-num min-w-0 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-2 text-xs"
                      />
                      <input
                        type="number"
                        value={bilReads}
                        onChange={(e) => setBilReads(Number(e.target.value) || 0)}
                        placeholder="Leituras estimadas"
                        className="font-mono-num min-w-0 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-2 text-xs"
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                        <input
                          type="checkbox"
                          checked={bilFreeTier}
                          onChange={(e) => setBilFreeTier(e.target.checked)}
                        />
                        Caiu dentro da cota gratuita (custo real R$ 0,00)
                      </label>
                      <button
                        type="button"
                        disabled={!bilOwnerUid}
                        onClick={() => void handleAddBillingEntry()}
                        className="rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-xs font-medium text-[var(--accent-fg)] disabled:opacity-40"
                      >
                        Salvar registro
                      </button>
                    </div>
                    <input
                      type="text"
                      value={bilNote}
                      onChange={(e) => setBilNote(e.target.value)}
                      placeholder="Observação curta (opcional)"
                      className="w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-2 text-xs"
                    />
                  </section>

                  {/* Calculadora de custos */}
                  <section className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-3">
                    <div className="flex items-center gap-1.5">
                      <Calculator className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                      <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                        Calculadora de sessão (Dev)
                      </h3>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-[11px]">
                      <label className="space-y-1">
                        <span className="flex justify-between text-[var(--text-secondary)]">
                          <span>Jogadores</span>
                          <span className="font-mono-num text-[var(--text-primary)]">{calcPlayers}</span>
                        </span>
                        <input
                          type="range"
                          min={2}
                          max={20}
                          value={calcPlayers}
                          onChange={(e) => setCalcPlayers(Number(e.target.value))}
                          className="w-full accent-[var(--accent)]"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="flex justify-between text-[var(--text-secondary)]">
                          <span>Duração (horas)</span>
                          <span className="font-mono-num text-[var(--text-primary)]">{calcHours}h</span>
                        </span>
                        <input
                          type="range"
                          min={1}
                          max={12}
                          step={0.5}
                          value={calcHours}
                          onChange={(e) => setCalcHours(Number(e.target.value))}
                          className="w-full accent-[var(--accent)]"
                        />
                      </label>
                      <div className="space-y-1">
                        <span className="block text-[var(--text-secondary)]">Uso de mídia</span>
                        <TonalSelect
                          value={calcProfile}
                          onChange={(val) =>
                            setCalcProfile(val as 'light' | 'moderate' | 'heavy')
                          }
                          ariaLabel="Uso de mídia"
                          surface="surface"
                          size="xs"
                          className="w-full"
                          options={[
                            { value: 'light', label: 'Leve (texto e dados)' },
                            { value: 'moderate', label: 'Moderado (fotos e alguns áudios)' },
                            { value: 'heavy', label: 'Intenso (áudio, GIF e música)' },
                          ]}
                        />
                      </div>
                      <label className="space-y-1">
                        <span className="flex justify-between text-[var(--text-secondary)]">
                          <span>Margem de segurança</span>
                          <span className="font-mono-num text-[var(--text-primary)]">{calcMargin}%</span>
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={5}
                          value={calcMargin}
                          onChange={(e) => setCalcMargin(Number(e.target.value))}
                          className="w-full accent-[var(--accent)]"
                        />
                      </label>
                    </div>
                    <div className="grid grid-cols-2 gap-2 rounded-lg bg-[var(--bg-surface)] p-3 font-mono-num text-[11px] sm:grid-cols-4">
                      <div>
                        <div className="text-[10px] text-[var(--text-muted)]">Escritas</div>
                        <div className="text-[var(--text-primary)]">{calcResult.estimatedWrites}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[var(--text-muted)]">Leituras</div>
                        <div className="text-[var(--text-primary)]">{calcResult.estimatedReads}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[var(--text-muted)]">Custo bruto</div>
                        <div className="text-[var(--text-primary)]">{formatBrl(calcResult.rawBrl)}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[var(--text-muted)]">Com margem</div>
                        <div className="font-semibold text-[var(--text-primary)]">
                          {formatBrl(calcResult.suggestedDailyBrl)}
                        </div>
                      </div>
                    </div>
                    {adminCalRows.length > 0 && (
                      <div className="text-[10px] text-[var(--text-muted)]">
                        Baseado em {adminCalRows.length} resumo(s) anônimo(s) coletado(s).
                      </div>
                    )}
                  </section>
                </>
              )}
            </div>
          )}

          {/* -------------------- SEÇÃO: ADMIN (DEV) -------------------- */}
          {section === 'admin' && isAdmin && (
            <div className="space-y-4">
              {/* Abas do Painel Admin */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1 rounded-xl bg-[var(--bg-subtle)] p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setDetailReturn(null);
                      setSelectedAdminRoomId(null);
                      setSelectedAdminUserUid(null);
                      setAdminTab('overview');
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                      adminTab === 'overview'
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Gauge className="h-3.5 w-3.5" />
                    Consumo e limites
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDetailReturn(null);
                      setSelectedAdminUserUid(null);
                      setSelectedAdminRoomId(null);
                      setAdminTab('rooms');
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                      adminTab === 'rooms'
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Radio className="h-3.5 w-3.5" />
                    Mesas online
                    <span className="font-mono-num text-[10px] text-[var(--text-muted)]">
                      {adminTotals.activeRoomsCount}/{adminRooms.length}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDetailReturn(null);
                      setSelectedAdminRoomId(null);
                      setSelectedAdminUserUid(null);
                      setAdminTab('accounts');
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                      adminTab === 'accounts'
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Users className="h-3.5 w-3.5" />
                    Contas e passes
                    <span className="font-mono-num text-[10px] text-[var(--text-muted)]">
                      {adminTotals.totalUsers}
                    </span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    void refreshAdminUsers();
                    void loadAdminExtras();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  title="Atualizar dados do painel Admin"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${
                      loadingAdminUsers || loadingAdminExtras ? 'animate-spin' : ''
                    }`}
                  />
                  Atualizar
                </button>
              </div>

              {/* ABA 1: Consumo global + Manutenção semanal e limites */}
              {adminTab === 'overview' && (
                <div className="space-y-4">
                  {/* Card 1: Visão global diária */}
                  <section className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                          Visão global do dia (Spark)
                        </h3>
                        <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                          Consolidado diário de todas as contas carregadas e tráfego estimado.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleExportAdminReport('csv')}
                          className="inline-flex items-center gap-1 rounded-md bg-[var(--bg-surface)] px-2.5 py-1 text-[10px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        >
                          <Download className="h-3 w-3" />
                          CSV
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExportAdminReport('json')}
                          className="inline-flex items-center gap-1 rounded-md bg-[var(--bg-surface)] px-2.5 py-1 text-[10px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        >
                          <Download className="h-3 w-3" />
                          JSON
                        </button>
                      </div>
                    </div>

                    {/* Barras de consumo contra cota diária gratuita */}
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {(() => {
                        const wPct = usagePct(adminTotals.writes, FREE_DAILY_WRITES);
                        const rPct = usagePct(adminTotals.reads, FREE_DAILY_READS);
                        return (
                          <>
                            <div className="rounded-lg bg-[var(--bg-surface)] p-3 space-y-1.5">
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="text-[var(--text-secondary)]">Escritas do dia</span>
                                <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                                  {wPct}%
                                </span>
                              </div>
                              <div className="font-mono-num text-sm font-semibold text-[var(--text-primary)]">
                                {adminTotals.writes.toLocaleString('pt-BR')}{' '}
                                <span className="text-[11px] font-normal text-[var(--text-muted)]">
                                  / {FREE_DAILY_WRITES.toLocaleString('pt-BR')}
                                </span>
                              </div>
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                                <div
                                  className={`h-full rounded-full transition-all ${usageBarColor(
                                    wPct,
                                    cfgDraft.warnThresholdPct,
                                    cfgDraft.audioBlockPct,
                                    cfgDraft.strictBlockPct
                                  )}`}
                                  style={{ width: `${wPct}%` }}
                                />
                              </div>
                            </div>

                            <div className="rounded-lg bg-[var(--bg-surface)] p-3 space-y-1.5">
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="text-[var(--text-secondary)]">Leituras do dia</span>
                                <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                                  {rPct}%
                                </span>
                              </div>
                              <div className="font-mono-num text-sm font-semibold text-[var(--text-primary)]">
                                {adminTotals.reads.toLocaleString('pt-BR')}{' '}
                                <span className="text-[11px] font-normal text-[var(--text-muted)]">
                                  / {FREE_DAILY_READS.toLocaleString('pt-BR')}
                                </span>
                              </div>
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                                <div
                                  className={`h-full rounded-full transition-all ${usageBarColor(
                                    rPct,
                                    cfgDraft.warnThresholdPct,
                                    cfgDraft.audioBlockPct,
                                    cfgDraft.strictBlockPct
                                  )}`}
                                  style={{ width: `${rPct}%` }}
                                />
                              </div>
                            </div>
                          </>
                        );
                      })()}
                    </div>

                    {/* Resumo estruturado */}
                    <div className="grid grid-cols-2 gap-2 font-mono-num text-[11px] sm:grid-cols-4">
                      <div className="rounded-lg bg-[var(--bg-surface)] p-2.5">
                        <div className="text-[10px] text-[var(--text-muted)]">Pacotes hoje</div>
                        <div className="mt-0.5 text-sm font-semibold text-[var(--text-primary)]">
                          {adminTotals.packets.toLocaleString('pt-BR')}
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--bg-surface)] p-2.5">
                        <div className="text-[10px] text-[var(--text-muted)]">Mídia trafegada</div>
                        <div className="mt-0.5 text-sm font-semibold text-[var(--text-primary)]">
                          {formatBytesCompact(adminTotals.mediaBytes)}
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--bg-surface)] p-2.5">
                        <div className="text-[10px] text-[var(--text-muted)]">Mesas ativas</div>
                        <div className="mt-0.5 text-sm font-semibold text-[var(--text-primary)]">
                          {adminTotals.activeRoomsCount}{' '}
                          <span className="text-[10px] font-normal text-[var(--text-muted)]">
                            / {adminRooms.length}
                          </span>
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--bg-surface)] p-2.5">
                        <div className="text-[10px] text-[var(--text-muted)]">Contas / Passes</div>
                        <div className="mt-0.5 text-sm font-semibold text-[var(--text-primary)]">
                          {adminTotals.totalUsers}{' '}
                          <span className="text-[10px] font-normal text-[var(--text-muted)]">
                            ({adminTotals.passCount} passe)
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[var(--divider)] pt-2.5 text-[11px] text-[var(--text-secondary)]">
                      <span>
                        Aprovadas: <strong className="font-mono-num text-[var(--ok)]">{adminTotals.approvedCount + adminTotals.passCount}</strong>
                      </span>
                      <span>
                        Pendentes: <strong className="font-mono-num text-[var(--warn)]">{adminTotals.pendingCount}</strong>
                      </span>
                      <span>
                        Bloqueadas: <strong className="font-mono-num text-[var(--danger)]">{adminTotals.blockedCount}</strong>
                      </span>
                      <span>
                        Resumos calibração: <strong className="font-mono-num text-[var(--text-primary)]">{adminCalRows.length}</strong>
                      </span>
                    </div>
                  </section>

                  {/* Card 2: Gráfico financeiro de consumo ao longo do tempo (Todas as contas / por conta) */}
                  <UsageTrendChart
                    variant="card"
                    title={
                      adminChartUid === 'all'
                        ? 'Evolução de consumo (Todas as contas)'
                        : 'Evolução de consumo por conta'
                    }
                    subtitle="Histórico local consolidado por Dia, Mês e Ano. Dados salvos apenas neste navegador."
                    dayMap={adminUsageDayMap}
                    defaultMetric="writes"
                    accountOptions={adminChartAccounts}
                    selectedAccountUid={adminChartUid}
                    onSelectAccountUid={setAdminChartUid}
                    showFreeQuotaLine
                    exportScope={adminChartUid === 'all' ? 'admin_global' : `admin_${adminChartUid.slice(0, 6)}`}
                    breakdownSource={
                      adminChartUid === 'all'
                        ? {
                            adminByUidByDay: usageStore.adminByUidByDay,
                            accountLabels: usageStore.accountLabels,
                          }
                        : undefined
                    }
                  />

                  {/* Card 3: Configurações globais (Dia de manutenção + Limiares 50/70/80) */}
                  <section className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-3">
                    <div className="flex items-center gap-1.5">
                      <Sliders className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                      <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                        Manutenção semanal e limites
                      </h3>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
                      <div className="space-y-1">
                        <span className="block text-[11px] text-[var(--text-secondary)]">
                          Dia fixo de manutenção
                        </span>
                        <TonalSelect
                          value={String(cfgDraft.maintenanceWeekday)}
                          onChange={(val) =>
                            setCfgDraft({ ...cfgDraft, maintenanceWeekday: Number(val) })
                          }
                          ariaLabel="Dia fixo de manutenção"
                          surface="surface"
                          size="xs"
                          className="w-full"
                          options={WEEKDAY_LABELS_PT.map((label, idx) => ({
                            value: String(idx),
                            label,
                          }))}
                        />
                      </div>
                      <label className="space-y-1">
                        <span className="text-[11px] text-[var(--text-secondary)]">
                          Câmbio (USD → BRL)
                        </span>
                        <input
                          type="number"
                          step="0.05"
                          value={cfgDraft.usdToBrl}
                          onChange={(e) =>
                            setCfgDraft({ ...cfgDraft, usdToBrl: Number(e.target.value) || 5.8 })
                          }
                          className="font-mono-num w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                        />
                      </label>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-[11px]">
                      <label className="space-y-1">
                        <span className="text-[var(--text-secondary)]">Aviso (%)</span>
                        <input
                          type="number"
                          min={10}
                          max={90}
                          value={cfgDraft.warnThresholdPct}
                          onChange={(e) =>
                            setCfgDraft({
                              ...cfgDraft,
                              warnThresholdPct: Number(e.target.value) || 50,
                            })
                          }
                          className="font-mono-num w-full rounded-lg bg-[var(--bg-surface)] px-2 py-1.5 text-center text-xs"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[var(--text-secondary)]">Áudio off (%)</span>
                        <input
                          type="number"
                          min={20}
                          max={95}
                          value={cfgDraft.audioBlockPct}
                          onChange={(e) =>
                            setCfgDraft({
                              ...cfgDraft,
                              audioBlockPct: Number(e.target.value) || 70,
                            })
                          }
                          className="font-mono-num w-full rounded-lg bg-[var(--bg-surface)] px-2 py-1.5 text-center text-xs"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[var(--text-secondary)]">Rígido (%)</span>
                        <input
                          type="number"
                          min={30}
                          max={100}
                          value={cfgDraft.strictBlockPct}
                          onChange={(e) =>
                            setCfgDraft({
                              ...cfgDraft,
                              strictBlockPct: Number(e.target.value) || 80,
                            })
                          }
                          className="font-mono-num w-full rounded-lg bg-[var(--bg-surface)] px-2 py-1.5 text-center text-xs"
                        />
                      </label>
                    </div>
                    <input
                      type="text"
                      value={cfgDraft.maintenanceNote}
                      onChange={(e) =>
                        setCfgDraft({ ...cfgDraft, maintenanceNote: e.target.value })
                      }
                      placeholder="Nota exibida no dia de manutenção"
                      className="w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                    />
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={savingCfg}
                        onClick={() => void handleSaveConfig()}
                        className="rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-xs font-medium text-[var(--accent-fg)] disabled:opacity-45"
                      >
                        {savingCfg ? 'Salvando...' : 'Salvar configurações'}
                      </button>
                    </div>
                  </section>
                </div>
              )}

              {/* ABA 2: Mesas online (Lista compacta + Detalhes da mesa) */}
              {adminTab === 'rooms' && (
                selectedAdminRoom ? (() => {
                  const r = selectedAdminRoom;
                  const hostAccount = adminUsers.find((u) => u.uid === r.hostUid) || null;
                  const creatorName =
                    r.hostDisplayName || hostAccount?.displayName || r.hostUid.slice(0, 8);
                  const occPct = usagePct(r.memberCount || 0, Math.max(1, r.maxMembers || 1));
                  const updatedRel = formatRelativeTimePtBr(r.updatedAt);
                  const createdExact = formatExactDateTimePtBr(r.createdAt);
                  const updatedExact = formatExactDateTimePtBr(r.updatedAt);
                  const boostMs = timestampToMillis(r.boostUntil);
                  const inviteExpMs = timestampToMillis(r.inviteExpiresAt);
                  const boostActive = boostMs > Date.now();
                  const hostDayMap = getAdminDayMap(usageStore, r.hostUid);
                  return (
                    <div className="space-y-4">
                      <section className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => handleAdminDetailBack('rooms')}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                          >
                            <ArrowLeft className="h-3.5 w-3.5" />
                            {detailReturn?.tab === 'accounts'
                              ? detailReturn.label
                              : 'Voltar para mesas'}
                          </button>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleCopy(r.id)}
                              className="inline-flex items-center gap-1 rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                            >
                              {copiedCode === r.id ? (
                                <Check className="h-3 w-3 text-[var(--ok)]" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                              Copiar código
                            </button>
                            {r.active && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await adminForceCloseRoom(r.id);
                                  onNotify?.(`Mesa ${r.id} encerrada remotamente.`);
                                  void loadAdminExtras();
                                }}
                                className="rounded-lg bg-[var(--danger-bg)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--danger)] hover:opacity-85"
                              >
                                Encerrar mesa
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                              {r.name}
                            </h3>
                            <span className="font-mono-num rounded bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                              {r.id}
                            </span>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                r.active
                                  ? 'bg-[var(--ok-bg)] text-[var(--ok)]'
                                  : 'bg-[var(--bg-surface)] text-[var(--text-muted)]'
                              }`}
                            >
                              {r.active ? 'Ativa' : 'Encerrada'}
                            </span>
                            {r.locked && (
                              <span className="inline-flex items-center gap-0.5 rounded bg-[var(--warn-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--warn)]">
                                <Lock className="h-2.5 w-2.5" />
                                Trancada
                              </span>
                            )}
                            <span className="inline-flex items-center gap-0.5 rounded bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]">
                              <Globe className="h-2.5 w-2.5" />
                              {r.visibility === 'public' ? 'Pública' : 'Privada'}
                            </span>
                            <span className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]">
                              {r.mode === 'max' ? 'Potência máx.' : 'Econômica'}
                            </span>
                            {boostActive && (
                              <span className="rounded bg-[var(--accent)]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-primary)]">
                                Impulso ativo
                              </span>
                            )}
                          </div>
                          {r.campaignLabel && (
                            <p className="text-[11px] text-[var(--text-secondary)]">
                              Campanha:{' '}
                              <span className="font-medium text-[var(--text-primary)]">
                                {r.campaignLabel}
                              </span>
                            </p>
                          )}
                        </div>

                        <div className="grid grid-cols-1 gap-2 text-[11px] sm:grid-cols-2 lg:grid-cols-4">
                          <div className="rounded-lg bg-[var(--bg-surface)] p-3 space-y-1">
                            <div className="text-[10px] text-[var(--text-muted)]">Mestre / Criador</div>
                            <div className="truncate font-semibold text-[var(--text-primary)]">
                              {creatorName}
                            </div>
                            <div className="font-mono-num truncate text-[10px] text-[var(--text-muted)]">
                              {r.hostUid.slice(0, 14)}…
                            </div>
                          </div>

                          <div className="rounded-lg bg-[var(--bg-surface)] p-3 space-y-0.5">
                            <div className="flex items-center gap-1 text-[10px] text-[var(--text-muted)]">
                              <Clock className="h-2.5 w-2.5" />
                              Criada em
                            </div>
                            <div className="font-mono-num font-medium text-[var(--text-primary)]">
                              {createdExact}
                            </div>
                            {r.createdAt ? (
                              <div className="text-[10px] text-[var(--text-muted)]">
                                {formatRelativeTimePtBr(r.createdAt)}
                              </div>
                            ) : null}
                          </div>

                          <div className="rounded-lg bg-[var(--bg-surface)] p-3 space-y-0.5">
                            <div className="flex items-center gap-1 text-[10px] text-[var(--text-muted)]">
                              <Clock className="h-2.5 w-2.5" />
                              Último acesso
                            </div>
                            <div className="font-mono-num font-medium text-[var(--text-primary)]">
                              {updatedExact}
                            </div>
                            {updatedRel ? (
                              <div className="text-[10px] text-[var(--text-muted)]">
                                {updatedRel}
                              </div>
                            ) : null}
                          </div>

                          <div className="rounded-lg bg-[var(--bg-surface)] p-3 space-y-1.5">
                            <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)]">
                              <span>Vagas ocupadas</span>
                              <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                                {r.memberCount}/{r.maxMembers}
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                              <div
                                className="h-full rounded-full bg-[var(--accent)] transition-all"
                                style={{ width: `${occPct}%` }}
                              />
                            </div>
                            <div className="font-mono-num text-[10px] text-[var(--text-muted)]">
                              {boostActive
                                ? `Impulso até ${formatExactDateTimePtBr(r.boostUntil)}`
                                : inviteExpMs > 0
                                ? `Convite: ${formatExactDateTimePtBr(r.inviteExpiresAt)}`
                                : `${occPct}% ocupada`}
                            </div>
                          </div>
                        </div>

                        {hostAccount && (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--bg-surface)] px-3 py-2.5">
                            <div className="min-w-0">
                              <div className="text-[10px] text-[var(--text-muted)]">
                                Conta vinculada do Mestre
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                <span className="truncate font-semibold text-[var(--text-primary)]">
                                  {hostAccount.displayName}
                                </span>
                                <span className="font-mono-num text-[10px] text-[var(--text-muted)]">
                                  · {hostAccount.packetsToday} pct · {hostAccount.writesToday ?? 0}W /{' '}
                                  {hostAccount.readsToday ?? 0}R
                                </span>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => openAdminAccountDetail(hostAccount.uid, r)}
                              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-primary)] hover:opacity-85"
                            >
                              Ver conta
                              <ChevronRight className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </section>

                      <UsageTrendChart
                        variant="card"
                        title={`Consumo da conta do Mestre (${creatorName})`}
                        subtitle="Histórico local registrado para a conta responsável por esta mesa."
                        dayMap={hostDayMap}
                        defaultMetric="writes"
                        showFreeQuotaLine
                        exportScope={`mesa_${r.id}`}
                      />
                    </div>
                  );
                })() : (
                  <section className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                          Mesas online ({adminTotals.activeRoomsCount} ativas · {adminTotals.closedRoomsCount} encerradas)
                        </h3>
                        <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                          Lista compacta — toque em Ver detalhes para metadados completos, conta do mestre e gráficos.
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleExportRoomsReport('csv')}
                          className="inline-flex items-center gap-1 rounded-md bg-[var(--bg-surface)] px-2.5 py-1 text-[10px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        >
                          <Download className="h-3 w-3" />
                          CSV
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExportRoomsReport('json')}
                          className="inline-flex items-center gap-1 rounded-md bg-[var(--bg-surface)] px-2.5 py-1 text-[10px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        >
                          <Download className="h-3 w-3" />
                          JSON
                        </button>
                      </div>
                    </div>

                    {/* Busca, filtro e ordenação */}
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative min-w-[160px] flex-1">
                        <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                        <input
                          type="text"
                          value={adminRoomSearch}
                          onChange={(e) => setAdminRoomSearch(e.target.value)}
                          placeholder="Buscar mesa, código, mestre ou campanha..."
                          className="w-full rounded-lg bg-[var(--bg-surface)] py-1.5 pr-2.5 pl-8 text-[11px]"
                        />
                      </div>
                      <TonalSelect
                        value={adminRoomFilter}
                        onChange={(val) =>
                          setAdminRoomFilter(
                            val as 'all' | 'active' | 'closed' | 'public' | 'private' | 'locked'
                          )
                        }
                        ariaLabel="Filtrar mesas"
                        surface="surface"
                        size="xs"
                        className="min-w-[116px]"
                        options={[
                          { value: 'all', label: 'Todas' },
                          { value: 'active', label: 'Ativas' },
                          { value: 'closed', label: 'Encerradas' },
                          { value: 'public', label: 'Públicas' },
                          { value: 'private', label: 'Privadas' },
                          { value: 'locked', label: 'Trancadas' },
                        ]}
                      />
                      <TonalSelect
                        value={adminRoomSort}
                        onChange={(val) =>
                          setAdminRoomSort(val as 'updated' | 'created' | 'members' | 'name')
                        }
                        ariaLabel="Ordenar mesas"
                        surface="surface"
                        size="xs"
                        align="right"
                        className="min-w-[132px]"
                        options={[
                          { value: 'updated', label: 'Último acesso' },
                          { value: 'created', label: 'Mais recentes' },
                          { value: 'members', label: 'Mais jogadores' },
                          { value: 'name', label: 'Nome (A–Z)' },
                        ]}
                      />
                    </div>

                    {filteredAdminRooms.length === 0 ? (
                      <div className="rounded-lg bg-[var(--bg-surface)] px-4 py-8 text-center text-xs text-[var(--text-muted)]">
                        {adminRooms.length === 0
                          ? 'Nenhuma Mesa registrada ainda.'
                          : 'Nenhuma Mesa corresponde aos filtros aplicados.'}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {filteredAdminRooms.map((r) => {
                          const creatorName =
                            r.hostDisplayName || userNameByUid.get(r.hostUid) || r.hostUid.slice(0, 8);
                          const updatedRel = formatRelativeTimePtBr(r.updatedAt);
                          const boostActive = timestampToMillis(r.boostUntil) > Date.now();
                          return (
                            <div
                              key={r.id}
                              onClick={() => openAdminRoomDetail(r.id)}
                              role="button"
                              tabIndex={0}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  openAdminRoomDetail(r.id);
                                }
                              }}
                              className="flex cursor-pointer items-center justify-between gap-3 rounded-xl bg-[var(--bg-surface)] px-3.5 py-2.5 transition-opacity hover:opacity-90"
                            >
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                                    {r.name}
                                  </span>
                                  <span className="font-mono-num rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]">
                                    {r.id}
                                  </span>
                                  <span
                                    className={`rounded px-1.5 py-0.5 text-[9px] font-semibold ${
                                      r.active
                                        ? 'bg-[var(--ok-bg)] text-[var(--ok)]'
                                        : 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                                    }`}
                                  >
                                    {r.active ? 'Ativa' : 'Encerrada'}
                                  </span>
                                  {r.locked && (
                                    <Lock className="h-3 w-3 text-[var(--warn)]" />
                                  )}
                                  {boostActive && (
                                    <span className="rounded bg-[var(--accent)]/15 px-1.5 py-0.5 text-[9px] font-semibold text-[var(--text-primary)]">
                                      Impulso
                                    </span>
                                  )}
                                </div>
                                <div className="truncate font-mono-num text-[10px] text-[var(--text-muted)]">
                                  {creatorName} · {r.memberCount}/{r.maxMembers} vagas
                                  {updatedRel ? ` · ${updatedRel}` : ''}
                                </div>
                              </div>

                              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1 text-[10px] font-medium text-[var(--text-secondary)]">
                                Ver detalhes
                                <ChevronRight className="h-3 w-3" />
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>
                )
              )}

              {/* ABA 3: Contas e passes (Lista compacta + Detalhes da conta) */}
              {adminTab === 'accounts' && (
                selectedAdminUser ? (() => {
                  const u = selectedAdminUser;
                  const badge = statusLabel(u.status);
                  const passActive = isUserPassActive(u);
                  const createdExact = formatExactDateTimePtBr(u.createdAt);
                  const lastAccessTs = u.updatedAt || u.createdAt;
                  const lastAccessExact = formatExactDateTimePtBr(lastAccessTs);
                  const lastAccessRel = formatRelativeTimePtBr(lastAccessTs);
                  const passUntilExact = u.premiumUntil
                    ? formatExactDateTimePtBr(u.premiumUntil)
                    : '';
                  const passUntilRel = u.premiumUntil
                    ? formatRelativeTimePtBr(u.premiumUntil)
                    : '';
                  const currentSlots = slotInputs[u.uid] ?? u.maxRoomSlots ?? 8;
                  const slotsDirty =
                    slotInputs[u.uid] !== undefined &&
                    slotInputs[u.uid] !== (u.maxRoomSlots ?? 8);
                  const userRooms = roomsByHostUid.get(u.uid) || [];
                  const userDayMap = getAdminDayMap(usageStore, u.uid);
                  return (
                    <div className="space-y-4">
                      <section className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => handleAdminDetailBack('accounts')}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                          >
                            <ArrowLeft className="h-3.5 w-3.5" />
                            {detailReturn?.tab === 'rooms'
                              ? detailReturn.label
                              : 'Voltar para contas'}
                          </button>

                          {u.uid !== user.uid && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {u.status !== 'approved' && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await adminSetUserStatus(u.uid, 'approved');
                                    onNotify?.(`${u.displayName} aprovado.`);
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg bg-[var(--ok-bg)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--ok)]"
                                >
                                  <UserCheck className="h-3.5 w-3.5" />
                                  Aprovar
                                </button>
                              )}
                              {u.status !== 'blocked' && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await adminSetUserStatus(u.uid, 'blocked');
                                    onNotify?.(`${u.displayName} bloqueado.`);
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg bg-[var(--danger-bg)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--danger)]"
                                >
                                  <UserX className="h-3.5 w-3.5" />
                                  Bloquear
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-3">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-surface)] text-sm font-semibold text-[var(--text-primary)]">
                            {(u.displayName || 'U').slice(0, 1).toUpperCase()}
                          </div>
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <h3 className="truncate text-sm font-semibold text-[var(--text-primary)]">
                                {u.displayName}
                              </h3>
                              <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${badge.tone}`}>
                                {badge.text}
                              </span>
                              {u.role === 'admin' && (
                                <span className="rounded bg-[var(--accent)]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-primary)]">
                                  Admin
                                </span>
                              )}
                              {passActive && u.role !== 'admin' && (
                                <span className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-primary)]">
                                  {tierLabel(u.tier, true)}
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono-num text-[10px] text-[var(--text-muted)]">
                              <button
                                type="button"
                                onClick={() => void handleCopy(u.uid)}
                                className="inline-flex items-center gap-1 hover:text-[var(--text-primary)]"
                                title="Copiar UID completo"
                              >
                                <span>UID: {u.uid.slice(0, 16)}…</span>
                                {copiedCode === u.uid ? (
                                  <Check className="h-2.5 w-2.5 text-[var(--ok)]" />
                                ) : (
                                  <Copy className="h-2.5 w-2.5" />
                                )}
                              </button>
                              {u.invitedByCode && <span>· Convite: {u.invitedByCode}</span>}
                            </div>
                          </div>
                        </div>

                        {/* Datas, consumo e passe */}
                        <div className="grid grid-cols-1 gap-2 text-[11px] sm:grid-cols-2 lg:grid-cols-4">
                          <div className="rounded-lg bg-[var(--bg-surface)] p-3 space-y-0.5">
                            <div className="flex items-center gap-1 text-[10px] text-[var(--text-muted)]">
                              <Clock className="h-2.5 w-2.5" />
                              Criada em
                            </div>
                            <div className="font-mono-num font-medium text-[var(--text-primary)]">
                              {createdExact}
                            </div>
                            {u.createdAt ? (
                              <div className="text-[10px] text-[var(--text-muted)]">
                                {formatRelativeTimePtBr(u.createdAt)}
                              </div>
                            ) : null}
                          </div>

                          <div className="rounded-lg bg-[var(--bg-surface)] p-3 space-y-0.5">
                            <div className="flex items-center gap-1 text-[10px] text-[var(--text-muted)]">
                              <Clock className="h-2.5 w-2.5" />
                              Último acesso
                            </div>
                            <div className="font-mono-num font-medium text-[var(--text-primary)]">
                              {lastAccessExact}
                            </div>
                            {lastAccessRel ? (
                              <div className="text-[10px] text-[var(--text-muted)]">
                                {lastAccessRel}
                              </div>
                            ) : null}
                          </div>

                          <div className="rounded-lg bg-[var(--bg-surface)] p-3 space-y-0.5">
                            <div className="text-[10px] text-[var(--text-muted)]">
                              Consumo ({u.quotaDay})
                            </div>
                            <div className="font-mono-num font-medium text-[var(--text-primary)]">
                              {u.packetsToday} pct · {u.writesToday ?? 0}W / {u.readsToday ?? 0}R
                            </div>
                            <div className="font-mono-num text-[10px] text-[var(--text-muted)]">
                              Mídia: {formatBytesCompact(u.mediaBytesToday)}
                            </div>
                          </div>

                          <div className="rounded-lg bg-[var(--bg-surface)] p-3 space-y-0.5">
                            <div className="text-[10px] text-[var(--text-muted)]">
                              Passe e vagas
                            </div>
                            <div className="font-medium text-[var(--text-primary)]">
                              {u.role === 'admin'
                                ? 'Admin · ilimitado'
                                : passActive
                                ? u.premiumUntil
                                  ? passUntilExact
                                  : 'Permanente'
                                : 'Sem passe ativo'}
                            </div>
                            <div className="font-mono-num text-[10px] text-[var(--text-muted)]">
                              Teto: {u.maxRoomSlots ?? 8} vagas
                              {passActive && passUntilRel ? ` · ${passUntilRel}` : ''}
                            </div>
                          </div>
                        </div>

                        {/* Controles de vagas e passes */}
                        {u.uid !== user.uid && u.status === 'approved' && (
                          <div className="rounded-lg bg-[var(--bg-surface)] p-3 space-y-2.5">
                            <div className="text-[10px] font-semibold text-[var(--text-secondary)]">
                              Gerenciar vagas e passes
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5">
                                <span className="text-[11px] text-[var(--text-secondary)]">
                                  Teto de vagas:
                                </span>
                                <input
                                  type="number"
                                  min={2}
                                  max={30}
                                  value={currentSlots}
                                  onChange={(e) =>
                                    setSlotInputs((prev) => ({
                                      ...prev,
                                      [u.uid]: Math.max(2, Math.min(30, Number(e.target.value) || 8)),
                                    }))
                                  }
                                  className="font-mono-num w-14 rounded-md bg-[var(--bg-subtle)] px-2 py-1 text-center text-[11px]"
                                />
                                {slotsDirty && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleSaveUserSlots(
                                        u.uid,
                                        u.displayName,
                                        u.tier,
                                        u.premiumUntil
                                      )
                                    }
                                    className="rounded-md bg-[var(--accent)] px-2.5 py-1 text-[10px] font-medium text-[var(--accent-fg)]"
                                  >
                                    Salvar
                                  </button>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleGrantPass(u.uid, u.displayName, 'premium', 24)
                                  }
                                  className="rounded-md bg-[var(--bg-subtle)] px-2.5 py-1 text-[10px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                                >
                                  +24h
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleGrantPass(u.uid, u.displayName, 'premium', 48)
                                  }
                                  className="rounded-md bg-[var(--bg-subtle)] px-2.5 py-1 text-[10px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                                >
                                  +48h
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleGrantPass(u.uid, u.displayName, 'premium', 24 * 30)
                                  }
                                  className="rounded-md bg-[var(--bg-subtle)] px-2.5 py-1 text-[10px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                                >
                                  +30d
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleGrantPass(u.uid, u.displayName, 'qa', 24)
                                  }
                                  className="rounded-md bg-[var(--bg-subtle)] px-2.5 py-1 text-[10px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                                >
                                  QA 24h
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleGrantPass(u.uid, u.displayName, 'premium', null)
                                  }
                                  className="rounded-md bg-[var(--bg-subtle)] px-2.5 py-1 text-[10px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                                >
                                  Permanente
                                </button>
                                {passActive && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleGrantPass(u.uid, u.displayName, 'approved', null)
                                    }
                                    className="rounded-md bg-[var(--danger-bg)] px-2.5 py-1 text-[10px] font-medium text-[var(--danger)]"
                                  >
                                    Remover passe
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        )}
                      </section>

                      {/* Gráfico individual da conta */}
                      <UsageTrendChart
                        variant="card"
                        title={`Consumo de ${u.displayName}`}
                        subtitle="Escritas, leituras, pacotes, mídia e custo estimado salvos localmente neste navegador."
                        dayMap={userDayMap}
                        defaultMetric="writes"
                        showFreeQuotaLine
                        exportScope={`conta_${u.uid.slice(0, 6)}`}
                      />

                      {/* Mesas associadas a esta conta */}
                      <section className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="text-xs font-semibold text-[var(--text-primary)]">
                            Mesas desta conta ({userRooms.length})
                          </h4>
                        </div>
                        {userRooms.length === 0 ? (
                          <p className="rounded-lg bg-[var(--bg-surface)] px-3 py-4 text-center text-[11px] text-[var(--text-muted)]">
                            Nenhuma mesa criada por esta conta nas últimas 40 mesas carregadas.
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {userRooms.map((r) => (
                              <div
                                key={r.id}
                                onClick={() => openAdminRoomDetail(r.id, u)}
                                role="button"
                                tabIndex={0}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    openAdminRoomDetail(r.id, u);
                                  }
                                }}
                                className="flex cursor-pointer items-center justify-between gap-3 rounded-xl bg-[var(--bg-surface)] px-3.5 py-2.5 transition-opacity hover:opacity-90"
                              >
                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                                      {r.name}
                                    </span>
                                    <span className="font-mono-num rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]">
                                      {r.id}
                                    </span>
                                    <span
                                      className={`rounded px-1.5 py-0.5 text-[9px] font-semibold ${
                                        r.active
                                          ? 'bg-[var(--ok-bg)] text-[var(--ok)]'
                                          : 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                                      }`}
                                    >
                                      {r.active ? 'Ativa' : 'Encerrada'}
                                    </span>
                                  </div>
                                  <div className="font-mono-num text-[10px] text-[var(--text-muted)]">
                                    {r.memberCount}/{r.maxMembers} vagas ·{' '}
                                    {formatRelativeTimePtBr(r.updatedAt) || formatExactDateTimePtBr(r.updatedAt)}
                                  </div>
                                </div>
                                <span className="inline-flex shrink-0 items-center gap-0.5 rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1 text-[10px] font-medium text-[var(--text-secondary)]">
                                  Ver mesa
                                  <ChevronRight className="h-3 w-3" />
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </section>
                    </div>
                  );
                })() : (
                  <section className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                          Contas e passes ({filteredAdminUsers.length} exibidas de {adminTotals.totalUsers})
                        </h3>
                        <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                          {adminTotals.pendingCount} pendente(s) · {adminTotals.passCount} com passe ·{' '}
                          {adminTotals.approvedCount} padrão · {adminTotals.blockedCount} bloqueada(s)
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleExportAdminReport('csv')}
                          className="inline-flex items-center gap-1 rounded-md bg-[var(--bg-surface)] px-2.5 py-1 text-[10px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        >
                          <Download className="h-3 w-3" />
                          CSV
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExportAdminReport('json')}
                          className="inline-flex items-center gap-1 rounded-md bg-[var(--bg-surface)] px-2.5 py-1 text-[10px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        >
                          <Download className="h-3 w-3" />
                          JSON
                        </button>
                      </div>
                    </div>

                    {/* Busca, filtro e ordenação */}
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative min-w-[160px] flex-1">
                        <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                        <input
                          type="text"
                          value={adminUserFilter}
                          onChange={(e) => setAdminUserFilter(e.target.value)}
                          placeholder="Buscar por nome, UID ou convite..."
                          className="w-full rounded-lg bg-[var(--bg-surface)] py-1.5 pr-2.5 pl-8 text-[11px]"
                        />
                      </div>
                      <TonalSelect
                        value={adminTierFilter}
                        onChange={(val) =>
                          setAdminTierFilter(
                            val as 'all' | 'pending' | 'approved' | 'pass' | 'blocked'
                          )
                        }
                        ariaLabel="Filtrar contas"
                        surface="surface"
                        size="xs"
                        className="min-w-[116px]"
                        options={[
                          { value: 'all', label: 'Todas' },
                          { value: 'pending', label: 'Pendentes' },
                          { value: 'approved', label: 'Padrão' },
                          { value: 'pass', label: 'Com passe' },
                          { value: 'blocked', label: 'Bloqueadas' },
                        ]}
                      />
                      <TonalSelect
                        value={adminUserSort}
                        onChange={(val) =>
                          setAdminUserSort(val as 'recent' | 'usage' | 'created' | 'name')
                        }
                        ariaLabel="Ordenar contas"
                        surface="surface"
                        size="xs"
                        align="right"
                        className="min-w-[132px]"
                        options={[
                          { value: 'recent', label: 'Último acesso' },
                          { value: 'usage', label: 'Maior consumo' },
                          { value: 'created', label: 'Mais recentes' },
                          { value: 'name', label: 'Nome (A–Z)' },
                        ]}
                      />
                    </div>

                    {filteredAdminUsers.length === 0 ? (
                      <div className="rounded-lg bg-[var(--bg-surface)] px-4 py-8 text-center text-xs text-[var(--text-muted)]">
                        Nenhuma conta encontrada para esse filtro.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {filteredAdminUsers.map((u) => {
                          const badge = statusLabel(u.status);
                          const passActive = isUserPassActive(u);
                          const lastAccessRel = formatRelativeTimePtBr(u.updatedAt || u.createdAt);
                          const roomCount = (roomsByHostUid.get(u.uid) || []).length;
                          return (
                            <div
                              key={u.uid}
                              onClick={() => openAdminAccountDetail(u.uid)}
                              role="button"
                              tabIndex={0}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  openAdminAccountDetail(u.uid);
                                }
                              }}
                              className="flex cursor-pointer items-center justify-between gap-3 rounded-xl bg-[var(--bg-surface)] px-3.5 py-2.5 transition-opacity hover:opacity-90"
                            >
                              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-subtle)] text-[11px] font-semibold text-[var(--text-primary)]">
                                  {(u.displayName || 'U').slice(0, 1).toUpperCase()}
                                </div>
                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                                      {u.displayName}
                                    </span>
                                    <span className={`rounded px-1.5 py-0.5 text-[9px] font-semibold ${badge.tone}`}>
                                      {badge.text}
                                    </span>
                                    {u.role === 'admin' && (
                                      <span className="rounded bg-[var(--accent)]/15 px-1.5 py-0.5 text-[9px] font-semibold text-[var(--text-primary)]">
                                        Admin
                                      </span>
                                    )}
                                    {passActive && u.role !== 'admin' && (
                                      <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[9px] font-medium text-[var(--text-primary)]">
                                        {tierLabel(u.tier, true)}
                                      </span>
                                    )}
                                  </div>
                                  <div className="truncate font-mono-num text-[10px] text-[var(--text-muted)]">
                                    {u.packetsToday} pct hoje
                                    {roomCount > 0 ? ` · ${roomCount} ${roomCount === 1 ? 'mesa' : 'mesas'}` : ''}
                                    {lastAccessRel ? ` · ${lastAccessRel}` : ''}
                                  </div>
                                </div>
                              </div>

                              <div className="flex shrink-0 items-center gap-1.5">
                                {u.uid !== user.uid && u.status === 'pending' && (
                                  <button
                                    type="button"
                                    onClick={async (e) => {
                                      e.stopPropagation();
                                      await adminSetUserStatus(u.uid, 'approved');
                                      onNotify?.(`${u.displayName} aprovado.`);
                                    }}
                                    className="inline-flex items-center gap-1 rounded-lg bg-[var(--ok-bg)] px-2 py-1 text-[10px] font-medium text-[var(--ok)]"
                                  >
                                    <UserCheck className="h-3 w-3" />
                                    Aprovar
                                  </button>
                                )}
                                <span className="inline-flex items-center gap-0.5 rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1 text-[10px] font-medium text-[var(--text-secondary)]">
                                  Ver detalhes
                                  <ChevronRight className="h-3 w-3" />
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>
                )
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
