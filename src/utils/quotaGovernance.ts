// Deterministic quota governance, 3-level economy mode (50/70/80%),
// weekly maintenance day, BRL cost estimator (Spark vs Blaze post-free),
// and offline-safe local ethical calibration engine (Edge Drift: seq or >30%).

export interface SystemGovernanceConfig {
  /** 0 = Domingo, 1 = Segunda, 2 = Terça, 3 = Quarta, 4 = Quinta, 5 = Sexta, 6 = Sábado */
  maintenanceWeekday: number;
  maintenanceNote: string;
  warnThresholdPct: number;
  audioBlockPct: number;
  strictBlockPct: number;
  usdToBrl: number;
}

export const DEFAULT_SYSTEM_CONFIG: SystemGovernanceConfig = {
  maintenanceWeekday: 3, // Quarta-feira (menor volume típico de sessões)
  maintenanceNote: 'Limpeza semanal de mídias temporárias e Mesas antigas.',
  warnThresholdPct: 50,
  audioBlockPct: 70,
  strictBlockPct: 80,
  usdToBrl: 5.8,
};

export const WEEKDAY_LABELS_PT = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
];

// Official Firestore post-free pricing references (excluding temporary trial credits)
export const FREE_DAILY_WRITES = 20_000;
export const FREE_DAILY_READS = 50_000;
export const FREE_DAILY_DELETES = 20_000;
export const USD_PER_100K_WRITES = 0.18;
export const USD_PER_100K_READS = 0.06;

/**
 * 0 = normal (<50%)
 * 1 = aviso leve (50%-69%) — apenas alerta discreto do sistema
 * 2 = moderado (70%-79%) — bloqueia envio/gravação de áudio, forwarding de áudio/arquivos e novas músicas
 * 3 = rígido (>=80%) — bloqueia áudio, gravação, imagens, GIFs, arquivos pesados e forwarding de mídia
 */
export type EconomyLevel = 0 | 1 | 2 | 3;

export interface EconomyEvaluation {
  level: EconomyLevel;
  usagePct: number;
  message: string | null;
  blockAudioAndRecord: boolean;
  blockImagesAndGifs: boolean;
  blockNewMusicDownloads: boolean;
  blockMediaForwarding: boolean;
  bypassedByPass: boolean;
}

export function evaluateEconomyLevel(params: {
  packetsToday: number;
  dailyLimit: number;
  hasActivePass: boolean;
  isOnlineTransport: boolean;
  config?: SystemGovernanceConfig;
}): EconomyEvaluation {
  const cfg = params.config || DEFAULT_SYSTEM_CONFIG;
  const safeLimit = Math.max(10, params.dailyLimit || 250);
  const usagePct = Math.round((Math.max(0, params.packetsToday) / safeLimit) * 100);

  // P2P local never connects to the cloud, so economy limits never apply to it.
  if (!params.isOnlineTransport) {
    return {
      level: 0,
      usagePct: 0,
      message: null,
      blockAudioAndRecord: false,
      blockImagesAndGifs: false,
      blockNewMusicDownloads: false,
      blockMediaForwarding: false,
      bypassedByPass: false,
    };
  }

  // Active premium / QA courtesy pass bypasses free-tier warnings and blockers.
  if (params.hasActivePass) {
    return {
      level: 0,
      usagePct,
      message: null,
      blockAudioAndRecord: false,
      blockImagesAndGifs: false,
      blockNewMusicDownloads: false,
      blockMediaForwarding: false,
      bypassedByPass: true,
    };
  }

  if (usagePct >= cfg.strictBlockPct) {
    return {
      level: 3,
      usagePct,
      message: `Economia máxima ativa (${usagePct}% do limite diário): apenas texto, dados e fichas estão liberados na Mesa Online. Áudio, gravação, imagens, GIFs e encaminhamento de arquivos foram pausados. Você pode usar a Mesa Local (P2P) sem limites.`,
      blockAudioAndRecord: true,
      blockImagesAndGifs: true,
      blockNewMusicDownloads: true,
      blockMediaForwarding: true,
      bypassedByPass: false,
    };
  }

  if (usagePct >= cfg.audioBlockPct) {
    return {
      level: 2,
      usagePct,
      message: `Modo de economia moderada (${usagePct}% do limite diário): envio e gravação de áudio, encaminhamento de arquivos e downloads de novas faixas estão pausados na Mesa Online.`,
      blockAudioAndRecord: true,
      blockImagesAndGifs: false,
      blockNewMusicDownloads: true,
      blockMediaForwarding: true,
      bypassedByPass: false,
    };
  }

  if (usagePct >= cfg.warnThresholdPct) {
    return {
      level: 1,
      usagePct,
      message: `Aviso de uso (${usagePct}% do limite diário): evite arquivos pesados para não ativar o modo de economia. Se a sessão for longa, considere a Mesa Local (P2P).`,
      blockAudioAndRecord: false,
      blockImagesAndGifs: false,
      blockNewMusicDownloads: false,
      blockMediaForwarding: false,
      bypassedByPass: false,
    };
  }

  return {
    level: 0,
    usagePct,
    message: null,
    blockAudioAndRecord: false,
    blockImagesAndGifs: false,
    blockNewMusicDownloads: false,
    blockMediaForwarding: false,
    bypassedByPass: false,
  };
}

export function isMaintenanceDayToday(config: SystemGovernanceConfig = DEFAULT_SYSTEM_CONFIG): boolean {
  return new Date().getDay() === config.maintenanceWeekday;
}

export interface CostEstimateResult {
  rawUsd: number;
  rawBrl: number;
  freeTierCovered: boolean;
  billedBrl: number;
  withMarginBrl: number;
}

export function estimateCloudCost(params: {
  writes: number;
  reads: number;
  usdToBrl?: number;
  safetyMarginPct?: number;
  withinFreeQuota?: boolean;
}): CostEstimateResult {
  const rate = params.usdToBrl ?? DEFAULT_SYSTEM_CONFIG.usdToBrl;
  const writes = Math.max(0, params.writes);
  const reads = Math.max(0, params.reads);
  const rawUsd =
    (writes / 100_000) * USD_PER_100K_WRITES + (reads / 100_000) * USD_PER_100K_READS;
  const rawBrl = rawUsd * rate;
  const freeTierCovered =
    params.withinFreeQuota ?? (writes <= FREE_DAILY_WRITES && reads <= FREE_DAILY_READS);
  const margin = Math.max(0, params.safetyMarginPct ?? 35) / 100;
  return {
    rawUsd,
    rawBrl,
    freeTierCovered,
    billedBrl: freeTierCovered ? 0 : rawBrl,
    withMarginBrl: rawBrl * (1 + margin),
  };
}

export function formatBrl(value: number): string {
  return value.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: value > 0 && value < 0.05 ? 4 : 2,
  });
}

export function estimateSessionSimulation(params: {
  players: number;
  durationHours: number;
  mediaProfile: 'light' | 'moderate' | 'heavy';
  usdToBrl: number;
  safetyMarginPct: number;
}): {
  estimatedWrites: number;
  estimatedReads: number;
  rawUsd: number;
  rawBrl: number;
  suggestedDailyBrl: number;
} {
  const players = Math.max(1, params.players);
  const hours = Math.max(0.5, params.durationHours);
  const writesPerPlayerHour =
    params.mediaProfile === 'heavy' ? 140 : params.mediaProfile === 'moderate' ? 75 : 35;
  const readsMultiplier =
    params.mediaProfile === 'heavy' ? players * 1.4 : players * 1.1;

  const estimatedWrites = Math.round(players * hours * writesPerPlayerHour);
  const estimatedReads = Math.round(estimatedWrites * Math.max(2, readsMultiplier));
  const est = estimateCloudCost({
    writes: estimatedWrites,
    reads: estimatedReads,
    usdToBrl: params.usdToBrl,
    safetyMarginPct: params.safetyMarginPct,
    withinFreeQuota: false,
  });

  return {
    estimatedWrites,
    estimatedReads,
    rawUsd: est.rawUsd,
    rawBrl: est.rawBrl,
    suggestedDailyBrl: est.withMarginBrl,
  };
}

/* ---------- Ethical Local Calibration Engine (Online Mesa Only) ---------- */

const CALIBRATION_STORAGE_KEY = 'yuki_calibration_local_v1';
const STABLE_SESSIONS_TARGET = 6;
const STABLE_VARIANCE_MAX = 0.15; // 15%
const EXTREME_DRIFT_PCT = 0.30; // 30% (requested by user)
const CONSECUTIVE_DRIFT_TARGET = 3;

export interface LocalCalibrationRecord {
  id: string;
  timestamp: number;
  durationMin: number;
  playerCount: number;
  packetsCount: number;
  estimatedWrites: number;
  estimatedReads: number;
  mediaBytes: number;
  mediaProfile: 'light' | 'moderate' | 'heavy';
  sentToCloud: boolean;
}

export interface LocalCalibrationState {
  consent: 'unset' | 'granted' | 'denied';
  mode: 'calibrating' | 'local_only' | 'recalibration_suggested';
  records: LocalCalibrationRecord[];
  pendingUpload: LocalCalibrationRecord[];
  baselineWritesPerPlayerHour: number | null;
  consecutiveDriftCount: number;
  driftReason: 'consecutive' | 'extreme' | null;
}

const DEFAULT_CAL_STATE: LocalCalibrationState = {
  consent: 'unset',
  mode: 'calibrating',
  records: [],
  pendingUpload: [],
  baselineWritesPerPlayerHour: null,
  consecutiveDriftCount: 0,
  driftReason: null,
};

export function loadLocalCalibrationState(): LocalCalibrationState {
  try {
    const raw = localStorage.getItem(CALIBRATION_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CAL_STATE };
    const parsed = JSON.parse(raw) as Partial<LocalCalibrationState>;
    return {
      consent:
        parsed.consent === 'granted' || parsed.consent === 'denied'
          ? parsed.consent
          : 'unset',
      mode:
        parsed.mode === 'local_only' || parsed.mode === 'recalibration_suggested'
          ? parsed.mode
          : 'calibrating',
      records: Array.isArray(parsed.records) ? parsed.records.slice(-40) : [],
      pendingUpload: Array.isArray(parsed.pendingUpload)
        ? parsed.pendingUpload.slice(-10)
        : [],
      baselineWritesPerPlayerHour:
        typeof parsed.baselineWritesPerPlayerHour === 'number'
          ? parsed.baselineWritesPerPlayerHour
          : null,
      consecutiveDriftCount: Math.max(0, Number(parsed.consecutiveDriftCount) || 0),
      driftReason:
        parsed.driftReason === 'consecutive' || parsed.driftReason === 'extreme'
          ? parsed.driftReason
          : null,
    };
  } catch {
    return { ...DEFAULT_CAL_STATE };
  }
}

export function saveLocalCalibrationState(state: LocalCalibrationState): void {
  try {
    localStorage.setItem(CALIBRATION_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

export function clearLocalCalibrationData(): LocalCalibrationState {
  const clean: LocalCalibrationState = { ...DEFAULT_CAL_STATE };
  saveLocalCalibrationState(clean);
  return clean;
}

function writesPerPlayerHour(rec: LocalCalibrationRecord): number {
  const hours = Math.max(0.15, rec.durationMin / 60);
  return rec.estimatedWrites / (Math.max(1, rec.playerCount) * hours);
}

/**
 * Evaluates a completed Online session locally.
 * - Never sends data unless consent === 'granted' and mode === 'calibrating'.
 * - Transitions to 'local_only' once ~6 sessions stabilize within 15%.
 * - Triggers 'recalibration_suggested' if 3 consecutive sessions drift moderately
 *   OR a single session deviates by more than 30% (extreme drift).
 */
export function recordCompletedOnlineSession(
  prev: LocalCalibrationState,
  input: Omit<LocalCalibrationRecord, 'id' | 'timestamp' | 'sentToCloud' | 'mediaProfile'>
): { nextState: LocalCalibrationState; shouldUploadNow: LocalCalibrationRecord | null } {
  const mbPerHour =
    (input.mediaBytes / (1024 * 1024)) / Math.max(0.2, input.durationMin / 60);
  const mediaProfile: 'light' | 'moderate' | 'heavy' =
    mbPerHour >= 4 ? 'heavy' : mbPerHour >= 0.8 ? 'moderate' : 'light';

  const rec: LocalCalibrationRecord = {
    id: `cal_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    timestamp: Date.now(),
    durationMin: Math.max(1, Math.min(1440, Math.round(input.durationMin))),
    playerCount: Math.max(1, Math.min(40, Math.round(input.playerCount))),
    packetsCount: Math.max(0, Math.round(input.packetsCount)),
    estimatedWrites: Math.max(0, Math.round(input.estimatedWrites)),
    estimatedReads: Math.max(0, Math.round(input.estimatedReads)),
    mediaBytes: Math.max(0, Math.round(input.mediaBytes)),
    mediaProfile,
    sentToCloud: false,
  };

  const records = [...prev.records, rec].slice(-40);

  if (prev.consent !== 'granted') {
    const nextState: LocalCalibrationState = { ...prev, records };
    saveLocalCalibrationState(nextState);
    return { nextState, shouldUploadNow: null };
  }

  if (prev.mode === 'calibrating') {
    const pendingUpload = [...prev.pendingUpload, rec].slice(-10);
    let nextMode: LocalCalibrationState['mode'] = 'calibrating';
    let baseline = prev.baselineWritesPerPlayerHour;

    if (records.length >= STABLE_SESSIONS_TARGET) {
      const sample = records.slice(-STABLE_SESSIONS_TARGET).map(writesPerPlayerHour);
      const mean = sample.reduce((a, b) => a + b, 0) / sample.length;
      if (mean > 0) {
        const maxDev = Math.max(...sample.map((v) => Math.abs(v - mean) / mean));
        if (maxDev <= STABLE_VARIANCE_MAX) {
          nextMode = 'local_only';
          baseline = mean;
        }
      }
    }

    const nextState: LocalCalibrationState = {
      ...prev,
      records,
      pendingUpload,
      mode: nextMode,
      baselineWritesPerPlayerHour: baseline,
      consecutiveDriftCount: 0,
      driftReason: null,
    };
    saveLocalCalibrationState(nextState);
    return { nextState, shouldUploadNow: rec };
  }

  // Already running locally: check Edge Drift
  const base = prev.baselineWritesPerPlayerHour;
  if (base && base > 0) {
    const currentRate = writesPerPlayerHour(rec);
    const deviation = Math.abs(currentRate - base) / base;
    if (deviation > EXTREME_DRIFT_PCT) {
      const nextState: LocalCalibrationState = {
        ...prev,
        records,
        mode: 'recalibration_suggested',
        driftReason: 'extreme',
        consecutiveDriftCount: prev.consecutiveDriftCount + 1,
      };
      saveLocalCalibrationState(nextState);
      return { nextState, shouldUploadNow: null };
    }
    if (deviation > STABLE_VARIANCE_MAX) {
      const nextConsec = prev.consecutiveDriftCount + 1;
      const shouldAsk = nextConsec >= CONSECUTIVE_DRIFT_TARGET;
      const nextState: LocalCalibrationState = {
        ...prev,
        records,
        mode: shouldAsk ? 'recalibration_suggested' : prev.mode,
        driftReason: shouldAsk ? 'consecutive' : null,
        consecutiveDriftCount: nextConsec,
      };
      saveLocalCalibrationState(nextState);
      return { nextState, shouldUploadNow: null };
    }
  }

  const nextState: LocalCalibrationState = {
    ...prev,
    records,
    consecutiveDriftCount: 0,
    driftReason: null,
  };
  saveLocalCalibrationState(nextState);
  return { nextState, shouldUploadNow: null };
}

/* ---------- Export Helpers (CSV / JSON) ---------- */

export function downloadTextFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function rowsToCsv(rows: Record<string, string | number | boolean | null | undefined>[]): string {
  if (rows.length === 0) return '';
  const headers = Object.keys(rows[0]);
  const esc = (v: unknown) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s) && !/^-\d+(?:[.,]\d+)?$/.test(s)) {
      s = `'${s}`;
    }
    if (/[",\n;]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  return [
    headers.join(';'),
    ...rows.map((r) => headers.map((h) => esc(r[h])).join(';')),
  ].join('\n');
}
