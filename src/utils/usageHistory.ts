import { estimateCloudCost } from './quotaGovernance';
import type { YukiUserPublicDoc } from '../firebase';

export type UsageGranularity = 'day' | 'month' | 'year';
export type UsageMetricKey = 'writes' | 'reads' | 'packets' | 'mediaBytes' | 'costBrl';

export interface UsageCounters {
  writes: number;
  reads: number;
  packets: number;
  mediaBytes: number;
  costBrl: number;
}

export interface UsageDaySnapshot extends UsageCounters {
  /** Intraday cumulative counters keyed by 2-digit local hour ('00'..'23'). */
  hours?: Record<string, UsageCounters>;
  updatedAt: number;
}

export interface UsageHistoryStore {
  version: 1;
  /** Personal history isolated per Firebase uid: uid -> YYYY-MM-DD -> snapshot */
  personalByDay: Record<string, Record<string, UsageDaySnapshot>>;
  /** Admin aggregate across all accounts: YYYY-MM-DD -> snapshot */
  adminGlobalByDay: Record<string, UsageDaySnapshot>;
  /** Admin per-account history: YYYY-MM-DD -> uid -> snapshot */
  adminByUidByDay: Record<string, Record<string, UsageDaySnapshot>>;
  /** Cached display names for accounts seen in Admin so historical filters stay readable. */
  accountLabels: Record<string, string>;
}

export interface UsageSeriesPoint {
  /** Stable identifier ('00'..'23', 'YYYY-MM-DD', or 'YYYY-MM') */
  key: string;
  /** Short X-axis label ('08h', '25', 'Dez') */
  shortLabel: string;
  /** Full tooltip label ('25/12/2026 · 08:00', '25/12/2026', 'Dezembro/2026') */
  fullLabel: string;
  /** Primary value plotted on the chart */
  value: number;
  /** Discrete delta for bar charts / tooltips (equals value on month/year, hourly delta on day) */
  delta: number;
  /** True when a real snapshot exists for this bucket */
  hasData: boolean;
  /** Underlying counters for rich tooltips */
  counters: UsageCounters;
}

export interface UsageChartSeries {
  granularity: UsageGranularity;
  metric: UsageMetricKey;
  periodKey: string;
  periodLabel: string;
  isCurrentPeriod: boolean;
  points: UsageSeriesPoint[];
  totalValue: number;
  avgActiveValue: number;
  peakValue: number;
  peakLabel: string;
  activeCount: number;
  firstRecordedDay: string | null;
  totalRecordedDays: number;
  lastUpdatedAt: number | null;
}

const STORAGE_KEY = 'yuki_usage_history_v1';
const MAX_DAYS_RETENTION = 400;
const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

const MONTH_SHORT_PT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

const MONTH_FULL_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

function emptyCounters(): UsageCounters {
  return { writes: 0, reads: 0, packets: 0, mediaBytes: 0, costBrl: 0 };
}

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

export function getLocalTodayKey(date = new Date()): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function getLocalMonthKey(date = new Date()): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`;
}

export function getLocalYearKey(date = new Date()): string {
  return String(date.getFullYear());
}

export function getDefaultPeriodKey(granularity: UsageGranularity): string {
  if (granularity === 'day') return getLocalTodayKey();
  if (granularity === 'month') return getLocalMonthKey();
  return getLocalYearKey();
}

export function getCurrentSlotKey(date = new Date()): string {
  const hh = pad2(date.getHours());
  const mm = pad2(Math.floor(date.getMinutes() / 15) * 15);
  return `${hh}:${mm}`;
}

/**
 * Normalizes legacy 2-digit hour keys ('09') and HH:MM keys ('09:22') into a 15-min slot ('09:00' / '09:15').
 */
function normalizeDaySlotKey(rawKey: string): string | null {
  if (/^\d{2}$/.test(rawKey)) {
    const h = Number(rawKey);
    if (h >= 0 && h <= 23) return `${pad2(h)}:00`;
    return null;
  }
  const m = /^(\d{2}):(\d{2})$/.exec(rawKey);
  if (m) {
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h >= 0 && h <= 23 && min >= 0 && min <= 59) {
      return `${pad2(h)}:${pad2(Math.floor(min / 15) * 15)}`;
    }
  }
  return null;
}

function slotIndexToKey(idx: number): string {
  const clamped = Math.max(0, Math.min(95, Math.floor(idx)));
  const h = Math.floor(clamped / 4);
  const m = (clamped % 4) * 15;
  return `${pad2(h)}:${pad2(m)}`;
}

function slotKeyToIndex(key: string): number {
  const m = /^(\d{2}):(\d{2})$/.exec(key);
  if (!m) return 0;
  return Math.max(0, Math.min(95, Number(m[1]) * 4 + Math.floor(Number(m[2]) / 15)));
}

function formatSlotShortLabel(slotKey: string): string {
  const [hh, mm] = slotKey.split(':');
  return mm === '00' ? `${hh}h` : `${hh}:${mm}`;
}

function buildNormalizedDaySlots(
  hours: Record<string, UsageCounters> | undefined
): Record<string, UsageCounters> {
  const out: Record<string, UsageCounters> = {};
  if (!hours) return out;
  for (const [rawKey, counters] of Object.entries(hours)) {
    const slotKey = normalizeDaySlotKey(rawKey);
    if (!slotKey || !counters) continue;
    out[slotKey] = maxCounters(out[slotKey], counters);
  }
  return out;
}

export function shiftPeriodKey(
  granularity: UsageGranularity,
  periodKey: string,
  delta: number
): string {
  if (granularity === 'year') {
    const y = Number(periodKey) || new Date().getFullYear();
    return String(y + delta);
  }
  if (granularity === 'month') {
    const [yRaw, mRaw] = periodKey.split('-').map(Number);
    const d = new Date(yRaw || new Date().getFullYear(), (mRaw || 1) - 1 + delta, 1);
    return getLocalMonthKey(d);
  }
  const [yRaw, mRaw, dRaw] = periodKey.split('-').map(Number);
  const d = new Date(
    yRaw || new Date().getFullYear(),
    (mRaw || 1) - 1,
    (dRaw || 1) + delta
  );
  return getLocalTodayKey(d);
}

export function formatPeriodLabel(
  granularity: UsageGranularity,
  periodKey: string
): string {
  if (granularity === 'year') return periodKey;
  if (granularity === 'month') {
    const [y, m] = periodKey.split('-').map(Number);
    const mName = MONTH_FULL_PT[(m || 1) - 1] || '';
    return `${mName} de ${y}`;
  }
  const [y, m, d] = periodKey.split('-').map(Number);
  const today = getLocalTodayKey();
  const formatted = `${pad2(d || 1)}/${pad2(m || 1)}/${y}`;
  return periodKey === today ? `Hoje · ${formatted}` : formatted;
}

export function formatDayShort(dayKey: string): string {
  const [y, m, d] = dayKey.split('-');
  if (!y || !m || !d) return dayKey;
  return `${d}/${m}/${y}`;
}

function normalizeCounters(input: {
  writes: number;
  reads: number;
  packets: number;
  mediaBytes: number;
  usdToBrl: number;
}): UsageCounters {
  const writes = Math.max(0, Math.round(Number(input.writes) || 0));
  const reads = Math.max(0, Math.round(Number(input.reads) || 0));
  const packets = Math.max(0, Math.round(Number(input.packets) || 0));
  const mediaBytes = Math.max(0, Math.round(Number(input.mediaBytes) || 0));
  const costBrl = estimateCloudCost({
    writes,
    reads,
    usdToBrl: input.usdToBrl,
    withinFreeQuota: false,
  }).rawBrl;
  return { writes, reads, packets, mediaBytes, costBrl };
}

function maxCounters(prev: UsageCounters | undefined, next: UsageCounters): UsageCounters {
  if (!prev) return { ...next };
  return {
    writes: Math.max(prev.writes || 0, next.writes),
    reads: Math.max(prev.reads || 0, next.reads),
    packets: Math.max(prev.packets || 0, next.packets),
    mediaBytes: Math.max(prev.mediaBytes || 0, next.mediaBytes),
    costBrl: Math.max(prev.costBrl || 0, next.costBrl),
  };
}

function sumCounters(list: UsageCounters[]): UsageCounters {
  const acc = emptyCounters();
  for (const c of list) {
    acc.writes += c.writes || 0;
    acc.reads += c.reads || 0;
    acc.packets += c.packets || 0;
    acc.mediaBytes += c.mediaBytes || 0;
    acc.costBrl += c.costBrl || 0;
  }
  return acc;
}

function hasAnyUsage(c: UsageCounters | undefined): boolean {
  if (!c) return false;
  return c.writes > 0 || c.reads > 0 || c.packets > 0 || c.mediaBytes > 0 || c.costBrl > 0;
}

function emptyStore(): UsageHistoryStore {
  return {
    version: 1,
    personalByDay: {},
    adminGlobalByDay: {},
    adminByUidByDay: {},
    accountLabels: {},
  };
}

function pruneMapByDay<T>(record: Record<string, T>, maxDays: number): Record<string, T> {
  const keys = Object.keys(record).filter((k) => DAY_KEY_RE.test(k)).sort();
  if (keys.length <= maxDays) return record;
  const keep = new Set(keys.slice(-maxDays));
  const out: Record<string, T> = {};
  for (const k of keys) {
    if (keep.has(k)) out[k] = record[k];
  }
  return out;
}

export function loadUsageHistoryStore(): UsageHistoryStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyStore();
    const parsed = JSON.parse(raw) as Partial<UsageHistoryStore>;
    if (!parsed || typeof parsed !== 'object') return emptyStore();
    return {
      version: 1,
      personalByDay:
        parsed.personalByDay && typeof parsed.personalByDay === 'object'
          ? parsed.personalByDay
          : {},
      adminGlobalByDay:
        parsed.adminGlobalByDay && typeof parsed.adminGlobalByDay === 'object'
          ? parsed.adminGlobalByDay
          : {},
      adminByUidByDay:
        parsed.adminByUidByDay && typeof parsed.adminByUidByDay === 'object'
          ? parsed.adminByUidByDay
          : {},
      accountLabels:
        parsed.accountLabels && typeof parsed.accountLabels === 'object'
          ? parsed.accountLabels
          : {},
    };
  } catch {
    return emptyStore();
  }
}

function saveUsageHistoryStore(store: UsageHistoryStore): void {
  try {
    store.adminGlobalByDay = pruneMapByDay(store.adminGlobalByDay, MAX_DAYS_RETENTION);
    store.adminByUidByDay = pruneMapByDay(store.adminByUidByDay, MAX_DAYS_RETENTION);
    for (const uid of Object.keys(store.personalByDay)) {
      store.personalByDay[uid] = pruneMapByDay(store.personalByDay[uid], MAX_DAYS_RETENTION);
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore quota / privacy mode storage errors silently
  }
}

function snapshotChanged(
  prev: UsageDaySnapshot | undefined,
  nextCounters: UsageCounters,
  hourKey: string | null
): boolean {
  if (!prev) return true;
  if (
    nextCounters.writes > (prev.writes || 0) ||
    nextCounters.reads > (prev.reads || 0) ||
    nextCounters.packets > (prev.packets || 0) ||
    nextCounters.mediaBytes > (prev.mediaBytes || 0)
  ) {
    return true;
  }
  if (hourKey && hasAnyUsage(nextCounters)) {
    const prevHour = prev.hours?.[hourKey];
    if (!prevHour) return true;
    if (
      nextCounters.writes > (prevHour.writes || 0) ||
      nextCounters.reads > (prevHour.reads || 0) ||
      nextCounters.packets > (prevHour.packets || 0) ||
      nextCounters.mediaBytes > (prevHour.mediaBytes || 0)
    ) {
      return true;
    }
  }
  return false;
}

function mergeDaySnapshot(
  prev: UsageDaySnapshot | undefined,
  incoming: UsageCounters,
  hourKey: string | null,
  now: number
): UsageDaySnapshot {
  const merged = maxCounters(prev, incoming);
  const hours: Record<string, UsageCounters> = prev?.hours ? { ...prev.hours } : {};
  if (hourKey && hasAnyUsage(merged)) {
    hours[hourKey] = maxCounters(hours[hourKey], merged);
  }
  return {
    ...merged,
    ...(Object.keys(hours).length > 0 ? { hours } : {}),
    updatedAt: now,
  };
}

function resolveUserDayKey(quotaDay: string | undefined, todayKey: string): string {
  if (quotaDay && DAY_KEY_RE.test(quotaDay)) return quotaDay;
  return todayKey;
}

/**
 * Records a local snapshot of the signed-in user's live Firestore counters.
 * Zero extra Firestore reads or writes. Returns updated store (or existing if unchanged).
 */
export function recordPersonalUsageSnapshot(
  userDoc: YukiUserPublicDoc,
  usdToBrl: number
): UsageHistoryStore {
  const store = loadUsageHistoryStore();
  if (!userDoc?.uid) return store;

  const todayKey = getLocalTodayKey();
  const dayKey = resolveUserDayKey(userDoc.quotaDay, todayKey);
  const slotKey = dayKey === todayKey ? getCurrentSlotKey() : null;
  const now = Date.now();

  const counters = normalizeCounters({
    writes: userDoc.writesToday ?? userDoc.packetsToday ?? 0,
    reads: userDoc.readsToday ?? 0,
    packets: userDoc.packetsToday ?? 0,
    mediaBytes: userDoc.mediaBytesToday ?? 0,
    usdToBrl,
  });

  if (!store.personalByDay[userDoc.uid]) {
    store.personalByDay[userDoc.uid] = {};
  }
  const prev = store.personalByDay[userDoc.uid][dayKey];
  if (!hasAnyUsage(counters) && !prev) return store;
  if (!snapshotChanged(prev, counters, slotKey)) return store;

  store.personalByDay[userDoc.uid][dayKey] = mergeDaySnapshot(prev, counters, slotKey, now);
  saveUsageHistoryStore(store);
  return store;
}

/**
 * Records local snapshots for all loaded accounts in Admin plus the global aggregate.
 * Groups users strictly by their own `quotaDay` so stale accounts never inflate today.
 */
export function recordAdminUsageSnapshots(
  users: YukiUserPublicDoc[],
  usdToBrl: number
): UsageHistoryStore {
  const store = loadUsageHistoryStore();
  if (!users || users.length === 0) return store;

  const todayKey = getLocalTodayKey();
  const currentSlot = getCurrentSlotKey();
  const now = Date.now();
  let dirty = false;
  const touchedDays = new Set<string>();

  for (const u of users) {
    if (!u?.uid) continue;
    const label = (u.displayName || u.uid.slice(0, 8)).trim();
    if (label && store.accountLabels[u.uid] !== label) {
      store.accountLabels[u.uid] = label;
      dirty = true;
    }

    const dayKey = resolveUserDayKey(u.quotaDay, todayKey);
    const slotKey = dayKey === todayKey ? currentSlot : null;
    const counters = normalizeCounters({
      writes: u.writesToday ?? u.packetsToday ?? 0,
      reads: u.readsToday ?? 0,
      packets: u.packetsToday ?? 0,
      mediaBytes: u.mediaBytesToday ?? 0,
      usdToBrl,
    });

    if (!store.adminByUidByDay[dayKey]) {
      store.adminByUidByDay[dayKey] = {};
    }
    const prevUser = store.adminByUidByDay[dayKey][u.uid];
    if (!hasAnyUsage(counters) && !prevUser) continue;

    if (snapshotChanged(prevUser, counters, slotKey)) {
      store.adminByUidByDay[dayKey][u.uid] = mergeDaySnapshot(
        prevUser,
        counters,
        slotKey,
        now
      );
      touchedDays.add(dayKey);
      dirty = true;
    }
  }

  for (const dayKey of touchedDays) {
    const byUid = store.adminByUidByDay[dayKey] || {};
    const userSnapshots = Object.values(byUid);
    const total = sumCounters(userSnapshots);
    const slotKey = dayKey === todayKey ? currentSlot : null;
    const prevGlobal = store.adminGlobalByDay[dayKey];
    store.adminGlobalByDay[dayKey] = mergeDaySnapshot(prevGlobal, total, slotKey, now);
  }

  if (dirty) {
    saveUsageHistoryStore(store);
  }
  return store;
}

/**
 * Extracts a single account's day map from Admin storage, or the global map when uid === 'all'.
 */
export function getAdminDayMap(
  store: UsageHistoryStore,
  uidFilter: string
): Record<string, UsageDaySnapshot> {
  if (!uidFilter || uidFilter === 'all') {
    return store.adminGlobalByDay;
  }
  const map: Record<string, UsageDaySnapshot> = {};
  for (const [dayKey, byUid] of Object.entries(store.adminByUidByDay)) {
    const snap = byUid[uidFilter];
    if (snap) map[dayKey] = snap;
  }
  return map;
}

export function getPersonalDayMap(
  store: UsageHistoryStore,
  uid: string
): Record<string, UsageDaySnapshot> {
  return store.personalByDay[uid] || {};
}

export function getKnownAdminAccountIds(
  store: UsageHistoryStore,
  liveUsers: YukiUserPublicDoc[]
): Array<{ uid: string; label: string }> {
  const map = new Map<string, string>();
  for (const u of liveUsers) {
    map.set(u.uid, u.displayName || u.uid.slice(0, 8));
  }
  for (const [dayUidMap] of Object.entries(store.adminByUidByDay).map(([, v]) => [v] as const)) {
    for (const uid of Object.keys(dayUidMap)) {
      if (!map.has(uid)) {
        map.set(uid, store.accountLabels[uid] || `Conta ${uid.slice(0, 6)}`);
      }
    }
  }
  return Array.from(map.entries())
    .map(([uid, label]) => ({ uid, label }))
    .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
}

export function buildUsageChartSeries(params: {
  dayMap: Record<string, UsageDaySnapshot>;
  granularity: UsageGranularity;
  metric: UsageMetricKey;
  periodKey: string;
}): UsageChartSeries {
  const { dayMap, granularity, metric, periodKey } = params;
  const allDays = Object.keys(dayMap).filter((k) => DAY_KEY_RE.test(k)).sort();
  const firstRecordedDay = allDays.length > 0 ? allDays[0] : null;
  const currentPeriodKey = getDefaultPeriodKey(granularity);
  const isCurrentPeriod = periodKey === currentPeriodKey;
  let lastUpdatedAt: number | null = null;

  const points: UsageSeriesPoint[] = [];

  if (granularity === 'day') {
    const snap = dayMap[periodKey];
    if (snap?.updatedAt) lastUpdatedAt = snap.updatedAt;
    const slotsMap = buildNormalizedDaySlots(snap?.hours);
    const recordedSlots = Object.keys(slotsMap).sort();

    // If a day snapshot exists without intraday buckets, place it at its updated 15-min slot
    // (or 23:45 fallback for historical days) so the point is still visible.
    const fallbackSlot =
      snap && recordedSlots.length === 0 && hasAnyUsage(snap)
        ? snap.updatedAt
          ? getCurrentSlotKey(new Date(snap.updatedAt))
          : '23:45'
        : null;

    let lastCumulative: UsageCounters = emptyCounters();
    let seenAny = false;
    const currentSlotIdx = slotKeyToIndex(getCurrentSlotKey());
    const lastRecordedSlotIdx =
      recordedSlots.length > 0 ? slotKeyToIndex(recordedSlots[recordedSlots.length - 1]) : 0;
    const maxSlotIdxToShow = isCurrentPeriod
      ? Math.max(currentSlotIdx, lastRecordedSlotIdx)
      : 95;

    for (let idx = 0; idx < 96; idx++) {
      const sk = slotIndexToKey(idx);
      const rawSlot = slotsMap[sk] || (fallbackSlot === sk && snap ? snap : undefined);
      const hasData = Boolean(rawSlot && hasAnyUsage(rawSlot));

      let counters: UsageCounters;
      let delta = 0;
      if (hasData && rawSlot) {
        const merged = maxCounters(seenAny ? lastCumulative : undefined, rawSlot);
        delta = Math.max(0, (merged[metric] || 0) - (lastCumulative[metric] || 0));
        lastCumulative = merged;
        counters = merged;
        seenAny = true;
      } else if (seenAny && idx <= maxSlotIdxToShow) {
        counters = { ...lastCumulative };
      } else {
        counters = emptyCounters();
      }

      const value = counters[metric] || 0;
      points.push({
        key: sk,
        shortLabel: formatSlotShortLabel(sk),
        fullLabel: `${formatDayShort(periodKey)} · ${sk}`,
        value: seenAny && idx <= maxSlotIdxToShow ? value : 0,
        delta,
        hasData,
        counters,
      });
    }
  } else if (granularity === 'month') {
    const [yRaw, mRaw] = periodKey.split('-').map(Number);
    const year = yRaw || new Date().getFullYear();
    const monthIndex = (mRaw || 1) - 1;
    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

    for (let d = 1; d <= daysInMonth; d++) {
      const dayKey = `${year}-${pad2(monthIndex + 1)}-${pad2(d)}`;
      const snap = dayMap[dayKey];
      const hasData = Boolean(snap && hasAnyUsage(snap));
      if (snap?.updatedAt && (!lastUpdatedAt || snap.updatedAt > lastUpdatedAt)) {
        lastUpdatedAt = snap.updatedAt;
      }
      const counters: UsageCounters = snap
        ? {
            writes: snap.writes || 0,
            reads: snap.reads || 0,
            packets: snap.packets || 0,
            mediaBytes: snap.mediaBytes || 0,
            costBrl: snap.costBrl || 0,
          }
        : emptyCounters();
      const value = counters[metric] || 0;
      points.push({
        key: dayKey,
        shortLabel: pad2(d),
        fullLabel: `${pad2(d)}/${pad2(monthIndex + 1)}/${year}`,
        value,
        delta: value,
        hasData,
        counters,
      });
    }
  } else {
    const year = Number(periodKey) || new Date().getFullYear();
    for (let m = 0; m < 12; m++) {
      const monthKey = `${year}-${pad2(m + 1)}`;
      const monthSnaps: UsageCounters[] = [];
      for (const dayKey of allDays) {
        if (!dayKey.startsWith(monthKey)) continue;
        const snap = dayMap[dayKey];
        if (!snap || !hasAnyUsage(snap)) continue;
        monthSnaps.push(snap);
        if (snap.updatedAt && (!lastUpdatedAt || snap.updatedAt > lastUpdatedAt)) {
          lastUpdatedAt = snap.updatedAt;
        }
      }
      const hasData = monthSnaps.length > 0;
      const counters = hasData ? sumCounters(monthSnaps) : emptyCounters();
      const value = counters[metric] || 0;
      points.push({
        key: monthKey,
        shortLabel: MONTH_SHORT_PT[m],
        fullLabel: `${MONTH_FULL_PT[m]} de ${year}`,
        value,
        delta: value,
        hasData,
        counters,
      });
    }
  }

  const activePoints = points.filter((p) => p.hasData);
  const activeCount = activePoints.length;

  let totalValue = 0;
  let peakValue = 0;
  let peakLabel = '—';
  let avgActiveValue = 0;

  if (granularity === 'day') {
    // Cumulative day curve: total is the latest real cumulative snapshot of the day.
    const latest = activePoints[activePoints.length - 1];
    totalValue = latest ? latest.value : 0;
    const peakSlot = activePoints.reduce<UsageSeriesPoint | null>(
      (best, curr) => (!best || curr.delta > best.delta ? curr : best),
      null
    );
    peakValue = peakSlot ? peakSlot.delta : 0;
    peakLabel = peakSlot ? peakSlot.shortLabel : '—';
    avgActiveValue =
      activeCount > 0
        ? activePoints.reduce((acc, p) => acc + p.delta, 0) / activeCount
        : 0;
  } else {
    totalValue = points.reduce((acc, p) => acc + p.value, 0);
    const peakPt = activePoints.reduce<UsageSeriesPoint | null>(
      (best, curr) => (!best || curr.value > best.value ? curr : best),
      null
    );
    peakValue = peakPt ? peakPt.value : 0;
    peakLabel = peakPt ? peakPt.fullLabel : '—';
    avgActiveValue = activeCount > 0 ? totalValue / activeCount : 0;
  }

  return {
    granularity,
    metric,
    periodKey,
    periodLabel: formatPeriodLabel(granularity, periodKey),
    isCurrentPeriod,
    points,
    totalValue,
    avgActiveValue,
    peakValue,
    peakLabel,
    activeCount,
    firstRecordedDay,
    totalRecordedDays: allDays.length,
    lastUpdatedAt,
  };
}

export function buildUsageExportRows(
  series: UsageChartSeries,
  scopeLabel: string
): Array<Record<string, string | number>> {
  return series.points
    .filter((p) => p.hasData)
    .map((p) => ({
      escopo: scopeLabel,
      granularidade: series.granularity,
      periodo: p.fullLabel,
      escritas: p.counters.writes,
      leituras: p.counters.reads,
      pacotes: p.counters.packets,
      midia_bytes: p.counters.mediaBytes,
      custo_est_brl: Number(p.counters.costBrl.toFixed(4)),
    }));
}

export interface UsageAccountBreakdownItem {
  uid: string;
  label: string;
  value: number;
  sharePct: number;
}

/**
 * Computes which accounts contributed to each point on the Admin global chart.
 * - Day (bar mode): discrete hourly delta per account.
 * - Day (area mode): cumulative value up to that hour per account (matching the curve).
 * - Month: daily total per account.
 * - Year: monthly sum per account.
 */
export function buildUsageBreakdownByPoint(params: {
  adminByUidByDay: Record<string, Record<string, UsageDaySnapshot>>;
  accountLabels: Record<string, string>;
  granularity: UsageGranularity;
  metric: UsageMetricKey;
  periodKey: string;
  dayMode: 'cumulative' | 'delta';
}): Record<string, UsageAccountBreakdownItem[]> {
  const {
    adminByUidByDay,
    accountLabels,
    granularity,
    metric,
    periodKey,
    dayMode,
  } = params;

  const result: Record<string, UsageAccountBreakdownItem[]> = {};

  const finalize = (rawMap: Map<string, number>): UsageAccountBreakdownItem[] => {
    const entries = Array.from(rawMap.entries())
      .filter(([, value]) => value > 0)
      .sort((a, b) => b[1] - a[1]);
    if (entries.length === 0) return [];
    const total = entries.reduce((sum, [, v]) => sum + v, 0) || 1;
    return entries.map(([uid, value]) => ({
      uid,
      label: accountLabels[uid] || `Conta ${uid.slice(0, 6)}`,
      value,
      sharePct: Math.round((value / total) * 100),
    }));
  };

  if (granularity === 'day') {
    const dayUsers = adminByUidByDay[periodKey];
    if (!dayUsers) return result;
    const uids = Object.keys(dayUsers);
    const normalizedByUid = new Map<string, Record<string, UsageCounters>>();
    for (const uid of uids) {
      normalizedByUid.set(uid, buildNormalizedDaySlots(dayUsers[uid]?.hours));
    }
    const lastByUid = new Map<string, number>();

    for (let idx = 0; idx < 96; idx++) {
      const sk = slotIndexToKey(idx);
      const bucketTotals = new Map<string, number>();

      for (const uid of uids) {
        const snap = dayUsers[uid];
        if (!snap) continue;
        const slots = normalizedByUid.get(uid) || {};
        const hasSlots = Object.keys(slots).length > 0;
        const fallbackSlot =
          !hasSlots && hasAnyUsage(snap)
            ? snap.updatedAt
              ? getCurrentSlotKey(new Date(snap.updatedAt))
              : '23:45'
            : null;
        const slotSnap = slots[sk] || (fallbackSlot === sk ? snap : undefined);
        const prevVal = lastByUid.get(uid) || 0;

        if (slotSnap) {
          const currVal = Math.max(prevVal, slotSnap[metric] || 0);
          const deltaVal = Math.max(0, currVal - prevVal);
          lastByUid.set(uid, currVal);
          const chosen = dayMode === 'delta' ? deltaVal : currVal;
          if (chosen > 0) bucketTotals.set(uid, chosen);
        } else if (dayMode === 'cumulative' && prevVal > 0) {
          bucketTotals.set(uid, prevVal);
        }
      }

      const items = finalize(bucketTotals);
      if (items.length > 0) result[sk] = items;
    }
    return result;
  }

  if (granularity === 'month') {
    const prefix = `${periodKey}-`;
    for (const [dayKey, byUid] of Object.entries(adminByUidByDay)) {
      if (!dayKey.startsWith(prefix)) continue;
      const totals = new Map<string, number>();
      for (const [uid, snap] of Object.entries(byUid)) {
        const v = snap?.[metric] || 0;
        if (v > 0) totals.set(uid, v);
      }
      const items = finalize(totals);
      if (items.length > 0) result[dayKey] = items;
    }
    return result;
  }

  // Year view: aggregate by YYYY-MM
  const yearPrefix = `${periodKey}-`;
  const monthMaps = new Map<string, Map<string, number>>();
  for (const [dayKey, byUid] of Object.entries(adminByUidByDay)) {
    if (!dayKey.startsWith(yearPrefix)) continue;
    const monthKey = dayKey.slice(0, 7);
    let mMap = monthMaps.get(monthKey);
    if (!mMap) {
      mMap = new Map<string, number>();
      monthMaps.set(monthKey, mMap);
    }
    for (const [uid, snap] of Object.entries(byUid)) {
      const v = snap?.[metric] || 0;
      if (v > 0) mMap.set(uid, (mMap.get(uid) || 0) + v);
    }
  }
  for (const [monthKey, mMap] of monthMaps.entries()) {
    const items = finalize(mMap);
    if (items.length > 0) result[monthKey] = items;
  }
  return result;
}

