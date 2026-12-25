import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Download,
  TrendingUp,
} from 'lucide-react';
import { TonalSelect } from './TonalSelect';
import {
  FREE_DAILY_READS,
  FREE_DAILY_WRITES,
  downloadTextFile,
  formatBrl,
  rowsToCsv,
} from '../utils/quotaGovernance';
import {
  buildUsageBreakdownByPoint,
  buildUsageChartSeries,
  buildUsageExportRows,
  formatDayShort,
  getDefaultPeriodKey,
  shiftPeriodKey,
  type UsageDaySnapshot,
  type UsageGranularity,
  type UsageMetricKey,
} from '../utils/usageHistory';

interface AccountOption {
  uid: string;
  label: string;
}

interface UsageTrendChartProps {
  title: string;
  subtitle?: string;
  dayMap: Record<string, UsageDaySnapshot>;
  defaultMetric?: UsageMetricKey;
  /** Optional account selector (used in Admin view). */
  accountOptions?: AccountOption[];
  selectedAccountUid?: string;
  onSelectAccountUid?: (uid: string) => void;
  /** Show Spark free daily reference line for writes/reads on Day/Month views. */
  showFreeQuotaLine?: boolean;
  /** Surface styling variant to nest cleanly inside parent tonal cards. */
  variant?: 'card' | 'nested';
  /** Scope name used in exported CSV/JSON filenames. */
  exportScope?: string;
  /** Optional per-account history source (Admin global view) to show contributors in tooltip. */
  breakdownSource?: {
    adminByUidByDay: Record<string, Record<string, UsageDaySnapshot>>;
    accountLabels: Record<string, string>;
  };
}

const METRIC_META: ReadonlyArray<{
  key: UsageMetricKey;
  label: string;
  shortLabel: string;
  color: string;
}> = [
  { key: 'writes', label: 'Escritas', shortLabel: 'Escritas', color: 'var(--accent)' },
  { key: 'reads', label: 'Leituras', shortLabel: 'Leituras', color: 'var(--ok)' },
  { key: 'packets', label: 'Pacotes', shortLabel: 'Pacotes', color: 'var(--warn)' },
  { key: 'mediaBytes', label: 'Mídia', shortLabel: 'Mídia', color: 'var(--text-primary)' },
  { key: 'costBrl', label: 'Custo est.', shortLabel: 'R$ est.', color: 'var(--danger)' },
];

const GRANULARITY_OPTIONS: ReadonlyArray<{ key: UsageGranularity; label: string }> = [
  { key: 'day', label: 'Dia' },
  { key: 'month', label: 'Mês' },
  { key: 'year', label: 'Ano' },
];

function formatMetricValue(metric: UsageMetricKey, value: number, compact = false): string {
  const n = Math.max(0, Number(value) || 0);
  if (metric === 'costBrl') return formatBrl(n);
  if (metric === 'mediaBytes') {
    if (n < 1024) return `${Math.round(n)} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(n >= 100 * 1024 ? 0 : 1)} KB`;
    if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
    return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  if (compact && n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (compact && n >= 10_000) return `${(n / 1_000).toFixed(0)}k`;
  if (compact && n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return Math.round(n).toLocaleString('pt-BR');
}

function niceCeil(value: number): number {
  if (value <= 0) return 10;
  const exp = Math.floor(Math.log10(value));
  const pow = Math.pow(10, exp);
  const frac = value / pow;
  const nice = frac <= 1 ? 1 : frac <= 2 ? 2 : frac <= 2.5 ? 2.5 : frac <= 5 ? 5 : 10;
  return nice * pow;
}

/**
 * Generates a smooth monotone cubic SVG path so financial curves never overshoot below zero.
 */
function buildSmoothLinePath(pts: Array<{ x: number; y: number }>): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
  const n = pts.length;
  const dx: number[] = [];
  const dy: number[] = [];
  const m: number[] = [];

  for (let i = 0; i < n - 1; i++) {
    dx.push(pts[i + 1].x - pts[i].x || 1);
    dy.push(pts[i + 1].y - pts[i].y);
    m.push(dy[i] / dx[i]);
  }

  const tangents: number[] = new Array(n).fill(0);
  tangents[0] = m[0];
  tangents[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (m[i - 1] * m[i] <= 0) {
      tangents[i] = 0;
    } else {
      tangents[i] = (m[i - 1] + m[i]) / 2;
    }
  }

  // Fritsch-Carlson monotonic clamping
  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(m[i]) < 1e-9) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
    } else {
      const a = tangents[i] / m[i];
      const b = tangents[i + 1] / m[i];
      const h = Math.hypot(a, b);
      if (h > 3) {
        const t = 3 / h;
        tangents[i] = t * a * m[i];
        tangents[i + 1] = t * b * m[i];
      }
    }
  }

  let d = `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;
  for (let i = 0; i < n - 1; i++) {
    const step = dx[i] / 3;
    const cp1x = pts[i].x + step;
    const cp1y = pts[i].y + tangents[i] * step;
    const cp2x = pts[i + 1].x - step;
    const cp2y = pts[i + 1].y - tangents[i + 1] * step;
    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${pts[i + 1].x.toFixed(2)} ${pts[i + 1].y.toFixed(2)}`;
  }
  return d;
}

export const UsageTrendChart: React.FC<UsageTrendChartProps> = ({
  title,
  subtitle,
  dayMap,
  defaultMetric = 'writes',
  accountOptions,
  selectedAccountUid = 'all',
  onSelectAccountUid,
  showFreeQuotaLine = false,
  variant = 'nested',
  exportScope = 'consumo',
  breakdownSource,
}) => {
  const gradientId = useId().replace(/:/g, '');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [chartWidth, setChartWidth] = useState(560);
  const [granularity, setGranularity] = useState<UsageGranularity>('month');
  const [periodKey, setPeriodKey] = useState<string>(() => getDefaultPeriodKey('month'));
  const [metric, setMetric] = useState<UsageMetricKey>(defaultMetric);
  const [chartMode, setChartMode] = useState<'area' | 'bar'>('area');
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const next = Math.max(260, Math.floor(el.clientWidth));
      setChartWidth((prev) => (Math.abs(prev - next) >= 2 ? next : prev));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const handleGranularityChange = (next: UsageGranularity) => {
    setGranularity(next);
    setPeriodKey(getDefaultPeriodKey(next));
    setHoverIndex(null);
  };

  const series = useMemo(
    () => buildUsageChartSeries({ dayMap, granularity, metric, periodKey }),
    [dayMap, granularity, metric, periodKey]
  );

  const breakdownByPoint = useMemo(() => {
    if (!breakdownSource) return null;
    return buildUsageBreakdownByPoint({
      adminByUidByDay: breakdownSource.adminByUidByDay,
      accountLabels: breakdownSource.accountLabels,
      granularity,
      metric,
      periodKey,
      dayMode: granularity === 'day' && chartMode === 'bar' ? 'delta' : 'cumulative',
    });
  }, [breakdownSource, granularity, metric, periodKey, chartMode]);

  const metricInfo = useMemo(
    () => METRIC_META.find((m) => m.key === metric) || METRIC_META[0],
    [metric]
  );

  // Use cumulative value for area mode and discrete delta for bar mode on Day view
  const plottedValues = useMemo(
    () =>
      series.points.map((p) =>
        granularity === 'day' && chartMode === 'bar' ? p.delta : p.value
      ),
    [series.points, granularity, chartMode]
  );

  const freeQuotaRef = useMemo(() => {
    if (!showFreeQuotaLine) return null;
    if (granularity === 'year') return null;
    if (metric === 'writes') return FREE_DAILY_WRITES;
    if (metric === 'reads') return FREE_DAILY_READS;
    return null;
  }, [showFreeQuotaLine, granularity, metric]);

  const height = chartWidth < 400 ? 186 : 212;
  const padLeft = metric === 'costBrl' ? 58 : 44;
  const padRight = 14;
  const padTop = 16;
  const padBottom = 26;
  const plotW = Math.max(80, chartWidth - padLeft - padRight);
  const plotH = Math.max(80, height - padTop - padBottom);

  const rawMax = useMemo(() => {
    let m = 0;
    for (const v of plottedValues) {
      if (v > m) m = v;
    }
    return m;
  }, [plottedValues]);

  // Only pull scale up to the free quota line if usage is at least 35% of it,
  // so small real values stay visually readable like a proper finance chart.
  const yMax = useMemo(() => {
    const candidate =
      freeQuotaRef && rawMax >= freeQuotaRef * 0.35
        ? Math.max(rawMax * 1.1, freeQuotaRef * 1.05)
        : rawMax * 1.18;
    return metric === 'costBrl'
      ? Math.max(0.01, candidate || 0.01)
      : niceCeil(candidate || 10);
  }, [rawMax, freeQuotaRef, metric]);

  const nPts = series.points.length;
  const xForIndex = (idx: number): number => {
    if (nPts <= 1) return padLeft + plotW / 2;
    if (chartMode === 'bar') {
      const slot = plotW / nPts;
      return padLeft + slot * idx + slot / 2;
    }
    return padLeft + (plotW * idx) / (nPts - 1);
  };
  const yForValue = (val: number): number => {
    const clamped = Math.max(0, Math.min(yMax, val));
    return padTop + plotH - (clamped / yMax) * plotH;
  };

  // For area chart, plot points up to the last bucket that has data (or across current span)
  const lastActiveIdx = useMemo(() => {
    let last = -1;
    series.points.forEach((p, idx) => {
      if (p.hasData) last = idx;
    });
    return last;
  }, [series.points]);

  const endPlotIdx = useMemo(() => {
    if (series.activeCount === 0 || lastActiveIdx < 0) return -1;
    const now = new Date();
    if (granularity === 'day') {
      const todayKey = getDefaultPeriodKey('day');
      if (periodKey < todayKey) return nPts - 1;
      if (periodKey === todayKey) {
        const currentSlotIdx = Math.floor((now.getHours() * 60 + now.getMinutes()) / 15);
        return Math.max(lastActiveIdx, Math.max(0, currentSlotIdx - 1));
      }
      return lastActiveIdx;
    }
    if (granularity === 'month') {
      const currentMonthKey = getDefaultPeriodKey('month');
      if (periodKey < currentMonthKey) return nPts - 1;
      if (periodKey === currentMonthKey) {
        const closedDayIdx = Math.max(0, now.getDate() - 2);
        return Math.max(lastActiveIdx, closedDayIdx);
      }
      return lastActiveIdx;
    }
    const currentYearKey = getDefaultPeriodKey('year');
    if (periodKey < currentYearKey) return nPts - 1;
    if (periodKey === currentYearKey) {
      const closedMonthIdx = Math.max(0, now.getMonth() - 1);
      return Math.max(lastActiveIdx, closedMonthIdx);
    }
    return lastActiveIdx;
  }, [series.activeCount, lastActiveIdx, granularity, periodKey, nPts]);

  const linePoints = useMemo(() => {
    if (series.activeCount === 0 || endPlotIdx < 0) return [];
    // Plot from index 0 through all closed periods (and up to lastActiveIdx if active later),
    // so closed days/months at 0 smoothly bend down onto the baseline instead of ending mid-air.
    const out: Array<{ x: number; y: number; idx: number; hasData: boolean }> = [];
    for (let i = 0; i <= endPlotIdx; i++) {
      const p = series.points[i];
      out.push({
        x: xForIndex(i),
        y: yForValue(plottedValues[i]),
        idx: i,
        hasData: p.hasData,
      });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [series.points, plottedValues, endPlotIdx, chartWidth, chartMode, yMax]);

  const linePath = useMemo(() => buildSmoothLinePath(linePoints), [linePoints]);

  const areaPath = useMemo(() => {
    if (linePoints.length < 2) return '';
    const baseY = padTop + plotH;
    const first = linePoints[0];
    const last = linePoints[linePoints.length - 1];
    return `${linePath} L ${last.x.toFixed(2)} ${baseY.toFixed(2)} L ${first.x.toFixed(2)} ${baseY.toFixed(2)} Z`;
  }, [linePath, linePoints, padTop, plotH]);

  const yTicks = useMemo(() => [0, 0.5, 1].map((t) => yMax * t), [yMax]);

  const xTickIndices = useMemo(() => {
    if (nPts <= 12) return series.points.map((_, i) => i);
    // For 15-min Day view (96 points), tick every 6h on narrow screens or 4h on desktop (plus last slot)
    const step =
      granularity === 'day'
        ? chartWidth < 400
          ? 24
          : 16
        : chartWidth < 400
        ? 6
        : 5;
    const set = new Set<number>([0, nPts - 1]);
    for (let i = step; i < nPts - 1; i += step) set.add(i);
    return Array.from(set).sort((a, b) => a - b);
  }, [nPts, series.points, chartWidth, granularity]);

  const handlePointerInteract = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    const clampedX = Math.max(padLeft, Math.min(padLeft + plotW, relX));
    if (nPts <= 1) {
      setHoverIndex(0);
      return;
    }
    const rawIdx =
      chartMode === 'bar'
        ? Math.floor(((clampedX - padLeft) / plotW) * nPts)
        : Math.round(((clampedX - padLeft) / plotW) * (nPts - 1));
    setHoverIndex(Math.max(0, Math.min(nPts - 1, rawIdx)));
  };

  const activePoint = hoverIndex !== null ? series.points[hoverIndex] : null;
  const activeValue = hoverIndex !== null ? plottedValues[hoverIndex] : 0;
  const activeX = hoverIndex !== null ? xForIndex(hoverIndex) : 0;
  const activeY = hoverIndex !== null ? yForValue(activeValue) : 0;

  const handleExport = (format: 'csv' | 'json') => {
    const rows = buildUsageExportRows(series, exportScope);
    if (rows.length === 0) return;
    const slug = `${exportScope}_${granularity}_${periodKey}`.replace(/[^a-z0-9_-]/gi, '_');
    if (format === 'json') {
      downloadTextFile(
        `yuki_${slug}.json`,
        JSON.stringify(
          {
            escopo: exportScope,
            granularidade: granularity,
            periodo: series.periodLabel,
            exportadoEm: new Date().toISOString(),
            registros: rows,
          },
          null,
          2
        ),
        'application/json'
      );
    } else {
      downloadTextFile(
        `yuki_${slug}.csv`,
        rowsToCsv(rows),
        'text/csv;charset=utf-8'
      );
    }
  };

  const containerCls =
    variant === 'card'
      ? 'rounded-xl bg-[var(--bg-subtle)] p-4 space-y-3.5'
      : 'rounded-xl bg-[var(--bg-surface)] p-3.5 space-y-3';
  const pillTrackCls =
    variant === 'card' ? 'bg-[var(--bg-surface)]' : 'bg-[var(--bg-subtle)]';
  const pillActiveCls =
    variant === 'card'
      ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'
      : 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm';

  const barWidth = Math.max(2, Math.min(26, (plotW / Math.max(1, nPts)) * 0.72));
  const freeQuotaY =
    freeQuotaRef && freeQuotaRef <= yMax ? yForValue(freeQuotaRef) : null;

  return (
    <div className={containerCls}>
      {/* Header row */}
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-xs font-semibold text-[var(--text-primary)]">{title}</h4>
            <span className="rounded-md bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-muted)]">
              Local
            </span>
          </div>
          {subtitle && (
            <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">{subtitle}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Granularity switch: Dia / Mês / Ano */}
          <div className={`inline-flex items-center gap-0.5 rounded-lg p-0.5 ${pillTrackCls}`}>
            {GRANULARITY_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => handleGranularityChange(opt.key)}
                className={`rounded-md px-2.5 py-1 text-[10px] font-medium transition-colors ${
                  granularity === opt.key
                    ? pillActiveCls
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Chart mode toggle: Área / Barras */}
          <div className={`inline-flex items-center gap-0.5 rounded-lg p-0.5 ${pillTrackCls}`}>
            <button
              type="button"
              onClick={() => setChartMode('area')}
              title="Curva de tendência"
              aria-label="Curva de tendência"
              className={`rounded-md p-1 transition-colors ${
                chartMode === 'area'
                  ? pillActiveCls
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <TrendingUp className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setChartMode('bar')}
              title="Barras por período"
              aria-label="Barras por período"
              className={`rounded-md p-1 transition-colors ${
                chartMode === 'bar'
                  ? pillActiveCls
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Controls row: period nav + optional account select + export */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setPeriodKey((p) => shiftPeriodKey(granularity, p, -1));
              setHoverIndex(null);
            }}
            aria-label="Período anterior"
            className={`rounded-md p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors ${pillTrackCls}`}
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-[116px] text-center font-mono-num text-[11px] font-medium text-[var(--text-primary)]">
            {series.periodLabel}
          </span>
          <button
            type="button"
            onClick={() => {
              setPeriodKey((p) => shiftPeriodKey(granularity, p, 1));
              setHoverIndex(null);
            }}
            disabled={series.isCurrentPeriod}
            aria-label="Próximo período"
            className={`rounded-md p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${pillTrackCls}`}
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
          {!series.isCurrentPeriod && (
            <button
              type="button"
              onClick={() => {
                setPeriodKey(getDefaultPeriodKey(granularity));
                setHoverIndex(null);
              }}
              className={`ml-1 rounded-md px-2 py-1 text-[10px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] ${pillTrackCls}`}
            >
              Atual
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {accountOptions && onSelectAccountUid && (
            <div className="min-w-[155px]">
              <TonalSelect
                value={selectedAccountUid}
                onChange={(val) => {
                  onSelectAccountUid(val);
                  setHoverIndex(null);
                }}
                options={[
                  { value: 'all', label: 'Todas as contas' },
                  ...accountOptions.map((a) => ({ value: a.uid, label: a.label })),
                ]}
                size="xs"
                surface={variant === 'card' ? 'surface' : 'subtle'}
                ariaLabel="Filtrar gráfico por conta"
              />
            </div>
          )}
          {series.activeCount > 0 && (
            <button
              type="button"
              onClick={() => handleExport('csv')}
              title="Exportar série atual em CSV"
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] ${pillTrackCls}`}
            >
              <Download className="h-3 w-3" />
              CSV
            </button>
          )}
        </div>
      </div>

      {/* Metric selector */}
      <div className="flex flex-wrap items-center gap-1">
        {METRIC_META.map((m) => {
          const active = metric === m.key;
          return (
            <button
              key={m.key}
              type="button"
              onClick={() => setMetric(m.key)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                active
                  ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]/60 hover:text-[var(--text-primary)]'
              }`}
              style={
                active && variant === 'card'
                  ? { backgroundColor: 'var(--bg-surface)' }
                  : undefined
              }
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{
                  backgroundColor: m.color,
                  opacity: active ? 1 : 0.45,
                }}
              />
              {m.label}
            </button>
          );
        })}
      </div>

      {/* Finance KPI strip */}
      <div className="grid grid-cols-3 gap-2">
        <div className={`rounded-lg px-2.5 py-2 ${pillTrackCls}`}>
          <div className="text-[10px] text-[var(--text-muted)]">
            {granularity === 'day' ? 'Acumulado' : 'Total'}
          </div>
          <div className="mt-0.5 truncate font-mono-num text-xs font-semibold text-[var(--text-primary)]">
            {formatMetricValue(metric, series.totalValue)}
          </div>
        </div>
        <div className={`rounded-lg px-2.5 py-2 ${pillTrackCls}`}>
          <div className="text-[10px] text-[var(--text-muted)]">
            {granularity === 'day'
              ? 'Média / 15 min ativo'
              : granularity === 'month'
              ? 'Média/dia ativo'
              : 'Média/mês ativo'}
          </div>
          <div className="mt-0.5 truncate font-mono-num text-xs font-semibold text-[var(--text-primary)]">
            {series.activeCount > 0
              ? formatMetricValue(metric, series.avgActiveValue)
              : '—'}
          </div>
        </div>
        <div className={`rounded-lg px-2.5 py-2 ${pillTrackCls}`}>
          <div className="truncate text-[10px] text-[var(--text-muted)]">
            {granularity === 'day' ? 'Maior salto' : 'Pico'}{' '}
            {series.activeCount > 0 && series.peakLabel !== '—' ? `(${series.peakLabel})` : ''}
          </div>
          <div className="mt-0.5 truncate font-mono-num text-xs font-semibold text-[var(--text-primary)]">
            {series.activeCount > 0
              ? formatMetricValue(metric, series.peakValue)
              : '—'}
          </div>
        </div>
      </div>

      {/* Chart canvas */}
      <div ref={containerRef} className="relative w-full select-none pt-1">
        {series.activeCount === 0 ? (
          <div
            className={`flex h-[168px] flex-col items-center justify-center rounded-xl px-4 text-center ${pillTrackCls}`}
          >
            <p className="text-xs font-medium text-[var(--text-secondary)]">
              Sem registros locais neste período
            </p>
            <p className="mt-1 max-w-xs text-[10px] text-[var(--text-muted)]">
              Os dados são salvos automaticamente neste navegador sempre que você abre a conta ou o painel Admin, sem gastar cota do servidor.
            </p>
          </div>
        ) : (
          <>
            <svg
              width={chartWidth}
              height={height}
              viewBox={`0 0 ${chartWidth} ${height}`}
              className="block w-full overflow-visible touch-none"
              onPointerMove={handlePointerInteract}
              onPointerDown={handlePointerInteract}
              onPointerLeave={() => setHoverIndex(null)}
            >
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={metricInfo.color} stopOpacity="0.24" />
                  <stop offset="100%" stopColor={metricInfo.color} stopOpacity="0.01" />
                </linearGradient>
              </defs>

              {/* Soft horizontal baseline ticks */}
              {yTicks.map((tickVal, idx) => {
                const y = yForValue(tickVal);
                return (
                  <g key={idx}>
                    <line
                      x1={padLeft}
                      x2={padLeft + plotW}
                      y1={y}
                      y2={y}
                      stroke="var(--divider)"
                      strokeOpacity={idx === 0 ? 0.65 : 0.35}
                      strokeDasharray={idx === 0 ? undefined : '3 3'}
                    />
                    <text
                      x={padLeft - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      fill="var(--text-muted)"
                      fontSize="10"
                      className="font-mono-num"
                    >
                      {formatMetricValue(metric, tickVal, true)}
                    </text>
                  </g>
                );
              })}

              {/* Optional Spark free-tier reference line */}
              {freeQuotaY !== null && freeQuotaRef !== null && (
                <g>
                  <line
                    x1={padLeft}
                    x2={padLeft + plotW}
                    y1={freeQuotaY}
                    y2={freeQuotaY}
                    stroke="var(--danger)"
                    strokeOpacity="0.45"
                    strokeDasharray="4 4"
                  />
                  <text
                    x={padLeft + plotW}
                    y={freeQuotaY - 4}
                    textAnchor="end"
                    fill="var(--danger)"
                    fontSize="9"
                    opacity="0.78"
                  >
                    Cota gratuita/dia ({formatMetricValue(metric, freeQuotaRef, true)})
                  </text>
                </g>
              )}

              {/* Bars mode */}
              {chartMode === 'bar' &&
                series.points.map((p, idx) => {
                  const val = plottedValues[idx];
                  if (!p.hasData && val <= 0) return null;
                  const cx = xForIndex(idx);
                  const barTop = yForValue(val);
                  const barH = Math.max(2, padTop + plotH - barTop);
                  const isActive = hoverIndex === idx;
                  return (
                    <rect
                      key={p.key}
                      x={cx - barWidth / 2}
                      y={barTop}
                      width={barWidth}
                      height={barH}
                      rx={Math.min(4, barWidth / 2)}
                      fill={metricInfo.color}
                      fillOpacity={hoverIndex === null ? (p.hasData ? 0.78 : 0.3) : isActive ? 1 : 0.35}
                    />
                  );
                })}

              {/* Area + smooth finance curve mode */}
              {chartMode === 'area' && (
                <>
                  {areaPath && (
                    <path d={areaPath} fill={`url(#${gradientId})`} />
                  )}
                  {linePath && linePoints.length >= 2 && (
                    <path
                      d={linePath}
                      fill="none"
                      stroke={metricInfo.color}
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                  {/* Permanent dot only on the last point; intermediate points appear strictly on hover */}
                  {linePoints.length > 0 && (() => {
                    const lastPt = linePoints[linePoints.length - 1];
                    if (hoverIndex === lastPt.idx) return null;
                    return (
                      <circle
                        cx={lastPt.x}
                        cy={lastPt.y}
                        r={3.5}
                        fill={metricInfo.color}
                        stroke={variant === 'card' ? 'var(--bg-subtle)' : 'var(--bg-surface)'}
                        strokeWidth="1.5"
                      />
                    );
                  })()}
                </>
              )}

              {/* Hover crosshair & focus dot */}
              {activePoint && (
                <g pointerEvents="none">
                  <line
                    x1={activeX}
                    x2={activeX}
                    y1={padTop}
                    y2={padTop + plotH}
                    stroke="var(--text-muted)"
                    strokeOpacity="0.45"
                    strokeDasharray="2 3"
                  />
                  <circle
                    cx={activeX}
                    cy={activeY}
                    r="4.5"
                    fill={metricInfo.color}
                    stroke={variant === 'card' ? 'var(--bg-subtle)' : 'var(--bg-surface)'}
                    strokeWidth="2"
                  />
                </g>
              )}

              {/* X-axis ticks */}
              {xTickIndices.map((idx) => (
                <text
                  key={series.points[idx].key}
                  x={xForIndex(idx)}
                  y={height - 6}
                  textAnchor={idx === 0 ? 'start' : idx === nPts - 1 ? 'end' : 'middle'}
                  fill="var(--text-muted)"
                  fontSize="10"
                  className="font-mono-num"
                >
                  {series.points[idx].shortLabel}
                </text>
              ))}
            </svg>

            {/* Floating tooltip kept inside container bounds */}
            {activePoint && (() => {
              const breakdown = breakdownByPoint?.[activePoint.key] || [];
              const topBreakdown = breakdown.slice(0, 4);
              const extraAccounts = Math.max(0, breakdown.length - topBreakdown.length);
              const extraSum =
                extraAccounts > 0
                  ? breakdown.slice(4).reduce((acc, item) => acc + item.value, 0)
                  : 0;
              const tooltipW = topBreakdown.length > 0 ? 224 : 176;
              return (
                <div
                  className="pointer-events-none absolute top-0 z-10 rounded-xl bg-[var(--bg-base)] px-3 py-2 shadow-lg"
                  style={{
                    width: tooltipW,
                    left: Math.max(
                      4,
                      Math.min(
                        chartWidth - tooltipW - 4,
                        activeX > chartWidth / 2
                          ? activeX - tooltipW - 10
                          : activeX + 10
                      )
                    ),
                  }}
                >
                  <div className="font-mono-num text-[10px] font-medium text-[var(--text-muted)]">
                    {activePoint.fullLabel}
                  </div>
                  <div className="mt-0.5 font-mono-num text-xs font-semibold text-[var(--text-primary)]">
                    {formatMetricValue(metric, activeValue)}
                    {granularity === 'day' && chartMode === 'bar' && activePoint.hasData && (
                      <span className="ml-1 text-[10px] font-normal text-[var(--text-muted)]">
                        nos 15 min
                      </span>
                    )}
                    {metric === 'costBrl' && (
                      <span className="ml-1 text-[10px] font-normal text-[var(--text-muted)]">
                        Blaze est.
                      </span>
                    )}
                  </div>
                  {activePoint.hasData ? (
                    <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-0.5 font-mono-num text-[10px] text-[var(--text-secondary)]">
                      <span>E: {activePoint.counters.writes.toLocaleString('pt-BR')}</span>
                      <span>L: {activePoint.counters.reads.toLocaleString('pt-BR')}</span>
                      <span>P: {activePoint.counters.packets.toLocaleString('pt-BR')}</span>
                      <span>{formatMetricValue('mediaBytes', activePoint.counters.mediaBytes)}</span>
                    </div>
                  ) : (
                    <div className="mt-1 text-[10px] text-[var(--text-muted)]">
                      Sem novo registro neste ponto
                    </div>
                  )}

                  {topBreakdown.length > 0 && (
                    <div className="mt-2 space-y-1 rounded-lg bg-[var(--bg-subtle)] px-2 py-1.5">
                      <div className="text-[9px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                        Por conta
                      </div>
                      {topBreakdown.map((item) => (
                        <div
                          key={item.uid}
                          className="flex items-center justify-between gap-2 text-[10px]"
                        >
                          <span className="truncate text-[var(--text-secondary)]">
                            {item.label}
                          </span>
                          <span className="shrink-0 font-mono-num font-medium text-[var(--text-primary)]">
                            {formatMetricValue(metric, item.value, true)}
                          </span>
                        </div>
                      ))}
                      {extraAccounts > 0 && (
                        <div className="flex items-center justify-between gap-2 text-[10px] text-[var(--text-muted)]">
                          <span>
                            +{extraAccounts} {extraAccounts === 1 ? 'conta' : 'contas'}
                          </span>
                          <span className="font-mono-num">
                            {formatMetricValue(metric, extraSum, true)}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}
          </>
        )}
      </div>

      {/* Footer note */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[var(--text-muted)]">
        <span>
          {series.firstRecordedDay
            ? `Histórico local desde ${formatDayShort(series.firstRecordedDay)} · ${series.totalRecordedDays} ${series.totalRecordedDays === 1 ? 'dia salvo' : 'dias salvos'}`
            : 'Histórico local inicia automaticamente hoje neste navegador.'}
        </span>
        {series.activeCount === 1 && (
          <span>
            Novos horários e dias são acumulados aqui automaticamente.
          </span>
        )}
      </div>
    </div>
  );
};
