import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Columns2,
  Dices,
  Download,
  FileText,
  ImagePlus,
  Minus,
  MoreHorizontal,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { buildInitialCustomData, ensureV2Schema } from '../data/plugins';
import { uid } from '../utils/storage';
import {
  buildSystemContext,
  evaluateCondition,
  evaluateDiceExpression,
  formulaContainsDice,
  type SystemEvalContext,
} from '../utils/systemEngine';
import { NumericDraftInput } from './NumericDraftInput';
import { Switch } from './Switch';
import { TonalSelect } from './TonalSelect';
import type {
  Character,
  CustomCharacterData,
  CustomListEntry,
  CustomSystemSchema,
  DiceRollEntry,
  PluginDefinition,
  SystemBlockDef,
  SystemSectionDef,
} from '../types';

export interface DynamicSystemSheetBodyProps {
  character: Character;
  plugin: PluginDefinition;
  schema: CustomSystemSchema;
  onChangeCharacter: (updated: Character) => void;
  onSelectPortrait?: (file: File) => void;
  onRollDiceEntry?: (entry: DiceRollEntry) => void;
  onNotify?: (msg: string) => void;
  /** Preview mode options (used inside System Studio live preview) */
  previewMode?: boolean;
  showHiddenInPreview?: boolean;
}

interface GenericSheetProps {
  character: Character;
  plugin: PluginDefinition;
  onChangeCharacter: (updated: Character) => void;
  onBack: () => void;
  onOpenDice: () => void;
  onRollDiceEntry?: (entry: DiceRollEntry) => void;
  onNotify?: (msg: string) => void;
  onExportJSON: () => void;
  onOpenPrintPreview: () => void;
  onDeleteCharacter: () => void;
  onSelectPortrait: (file: File) => void;
  canSplit: boolean;
  isSplit: boolean;
  onToggleSplit: () => void;
  isExistingCharacter?: boolean;
  onSaveDraft?: () => void;
  hasUnsavedChanges?: boolean;
}

/* ---------- Interactive SVG Progress Clock ---------- */
const ProgressClock: React.FC<{
  value: number;
  max: number;
  onChange: (next: number) => void;
  label: string;
}> = ({ value, max, onChange, label }) => {
  const safeMax = Math.max(2, Math.min(12, max));
  const safeVal = Math.max(0, Math.min(safeMax, value));
  const cx = 32;
  const cy = 32;
  const r = 28;

  const slices = Array.from({ length: safeMax }, (_, idx) => {
    const startAngle = (idx * 2 * Math.PI) / safeMax - Math.PI / 2;
    const endAngle = ((idx + 1) * 2 * Math.PI) / safeMax - Math.PI / 2;
    const x1 = cx + r * Math.cos(startAngle);
    const y1 = cy + r * Math.sin(startAngle);
    const x2 = cx + r * Math.cos(endAngle);
    const y2 = cy + r * Math.sin(endAngle);
    const largeArc = endAngle - startAngle > Math.PI ? 1 : 0;
    const d = `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`;
    const filled = idx < safeVal;
    return (
      <path
        key={idx}
        d={d}
        onClick={() => onChange(idx + 1 === safeVal ? idx : idx + 1)}
        className="cursor-pointer transition-colors"
        fill={filled ? 'var(--accent)' : 'var(--bg-surface)'}
        stroke="var(--divider)"
        strokeWidth={1.5}
      />
    );
  });

  return (
    <div className="flex items-center gap-3">
      <svg
        width="64"
        height="64"
        viewBox="0 0 64 64"
        role="img"
        aria-label={`${label}: ${safeVal} de ${safeMax}`}
        className="shrink-0 select-none"
      >
        {slices}
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          stroke="var(--text-muted)"
          strokeOpacity={0.35}
          strokeWidth={1.5}
          pointerEvents="none"
        />
      </svg>
      <div className="flex flex-col gap-1.5">
        <div className="font-mono-num text-sm font-semibold text-[var(--text-primary)]">
          {safeVal} / {safeMax}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onChange(Math.max(0, safeVal - 1))}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
            aria-label="Diminuir segmento"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onChange(Math.min(safeMax, safeVal + 1))}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
            aria-label="Avançar segmento"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          {safeVal > 0 && (
            <button
              type="button"
              onClick={() => onChange(0)}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] transition-colors"
              aria-label="Zerar relógio"
              title="Zerar"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

/* ---------- Reusable Dynamic Sheet Body (Used in Sheet & Studio Live Preview) ---------- */

export const DynamicSystemSheetBody: React.FC<DynamicSystemSheetBodyProps> = ({
  character: c,
  plugin,
  schema: rawSchema,
  onChangeCharacter,
  onSelectPortrait,
  onRollDiceEntry,
  onNotify,
  previewMode = false,
  showHiddenInPreview = false,
}) => {
  const schema = useMemo(() => ensureV2Schema(rawSchema), [rawSchema]);
  const tabs = schema.tabs || [];
  const cd: CustomCharacterData = useMemo(
    () => c.customData || buildInitialCustomData(schema, c.level),
    [c.customData, schema, c.level]
  );

  const ctx: SystemEvalContext = useMemo(
    () => buildSystemContext(schema, cd, c),
    [schema, cd, c]
  );

  const visibleTabs = useMemo(() => {
    return tabs.filter((t) => {
      if (showHiddenInPreview) return true;
      return evaluateCondition(t.visibleIf, ctx, true);
    });
  }, [tabs, ctx, showHiddenInPreview]);

  const [activeTabId, setActiveTabId] = useState<string>(
    visibleTabs[0]?.id || tabs[0]?.id || ''
  );
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const [tagDrafts, setTagDrafts] = useState<Record<string, string>>({});
  const [lastInlineRoll, setLastInlineRoll] = useState<DiceRollEntry | null>(null);
  const portraitInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (visibleTabs.length === 0) return;
    if (!visibleTabs.some((t) => t.id === activeTabId)) {
      setActiveTabId(visibleTabs[0].id);
    }
  }, [visibleTabs, activeTabId]);

  const currentTab =
    visibleTabs.find((t) => t.id === activeTabId) || visibleTabs[0] || null;

  const commitCustom = (
    patch: Partial<CustomCharacterData>,
    rootPatch?: Partial<Character>
  ) => {
    const nextCd: CustomCharacterData = { ...cd, ...patch };
    onChangeCharacter({
      ...c,
      ...(rootPatch || {}),
      class: nextCd.archetype,
      customData: nextCd,
      updatedAt: Date.now(),
    });
  };

  const triggerRoll = (label: string, expression: string, extraVars?: Record<string, string | number | boolean>) => {
    let evalCtx = ctx;
    if (extraVars) {
      const nextVars = new Map(ctx.vars);
      for (const [k, v] of Object.entries(extraVars)) {
        nextVars.set(k.toLowerCase(), v);
      }
      evalCtx = { ...ctx, vars: nextVars };
    }
    const res = evaluateDiceExpression(expression, evalCtx, label);
    if (res.error) {
      onNotify?.(`Erro ao rolar ${label}: ${res.error}`);
      return;
    }
    const entry: DiceRollEntry = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      summary: res.summary,
      result: res.total,
      rolls: res.keptRolls.length > 0 ? res.keptRolls : res.rolls,
      sides: res.sides,
      qty: res.qty,
      mod: res.mod,
    };
    setLastInlineRoll(entry);
    onRollDiceEntry?.(entry);
    if (!previewMode) {
      onNotify?.(`Rolagem: ${entry.summary}`);
    }
  };

  const renderBlock = (blk: SystemBlockDef, isCondHidden: boolean) => {
    const spanClass =
      blk.span === 'full'
        ? 'col-span-full'
        : blk.span === 3
        ? 'sm:col-span-2 lg:col-span-3'
        : blk.span === 2
        ? 'sm:col-span-2'
        : '';

    const hiddenOverlayClass = isCondHidden
      ? 'opacity-50 ring-1 ring-dashed ring-[var(--text-muted)]'
      : '';

    const rollBtn =
      blk.rollFormula && blk.rollFormula.trim() ? (
        <button
          type="button"
          onClick={() => triggerRoll(blk.label || blk.key, blk.rollFormula!)}
          title={`Rolar: ${blk.rollFormula}`}
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--accent)] hover:text-[var(--accent-fg)] transition-colors"
          aria-label={`Rolar ${blk.label}`}
        >
          <Dices className="h-3.5 w-3.5" />
        </button>
      ) : null;

    if (blk.kind === 'attribute') {
      const val = cd.attributes[blk.key] ?? blk.defaultValue ?? 0;
      return (
        <div
          key={blk.id}
          className={`rounded-xl bg-[var(--bg-subtle)] p-3 ${spanClass} ${hiddenOverlayClass}`}
        >
          <div className="flex items-center justify-between gap-1.5">
            <div className="min-w-0">
              <span className="font-mono-num text-xs font-semibold text-[var(--text-primary)]">
                {blk.key}
              </span>
              <span className="ml-1.5 truncate text-[11px] text-[var(--text-secondary)]">
                {blk.label}
              </span>
            </div>
            {rollBtn}
          </div>
          <NumericDraftInput
            value={val}
            min={blk.min}
            max={blk.max}
            fallbackValue={blk.defaultValue ?? 0}
            ariaLabel={`${blk.key} ${blk.label}`}
            onCommit={(nextVal) =>
              commitCustom({
                attributes: { ...cd.attributes, [blk.key]: nextVal },
              })
            }
            className="font-mono-num mt-2 w-full rounded-lg bg-[var(--bg-surface)] px-2 py-1.5 text-center text-lg font-semibold"
          />
          {blk.helpText && (
            <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">{blk.helpText}</p>
          )}
        </div>
      );
    }

    if (blk.kind === 'derived') {
      const evalRes = ctx.derived[blk.key] ?? { value: 0 };
      const displayVal =
        typeof evalRes.value === 'boolean'
          ? evalRes.value
            ? 'Sim'
            : 'Não'
          : evalRes.value;
      return (
        <div
          key={blk.id}
          className={`rounded-xl bg-[var(--bg-subtle)] p-3 flex flex-col justify-between ${spanClass} ${hiddenOverlayClass}`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-[var(--text-secondary)] truncate">
                {blk.label}
              </div>
              <div className="font-mono-num text-[10px] text-[var(--text-muted)] truncate">
                @{blk.key}
              </div>
            </div>
            {rollBtn}
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <div className="font-mono-num text-xl font-semibold text-[var(--text-primary)]">
              {blk.suffix === '+' && typeof displayVal === 'number' && displayVal >= 0
                ? `+${displayVal}`
                : String(displayVal)}
              {blk.suffix && blk.suffix !== '+' ? (
                <span className="ml-1 text-xs font-normal text-[var(--text-secondary)]">
                  {blk.suffix}
                </span>
              ) : null}
            </div>
          </div>
          {evalRes.error && (
            <p className="mt-1 text-[10px] text-[var(--danger)]">{evalRes.error}</p>
          )}
        </div>
      );
    }

    if (blk.kind === 'resource') {
      const state = cd.resources[blk.key] || {
        current: blk.defaultMax ?? 10,
        maxBonus: 0,
      };
      const baseMax = ctx.resourceMaxes[blk.key] ?? Number(blk.defaultMax || 10);
      const totalMax = baseMax + Number(state.maxBonus || 0);
      const pct =
        totalMax > 0
          ? Math.max(0, Math.min(100, Math.round((state.current / totalMax) * 100)))
          : 0;
      const hasDiceMax = formulaContainsDice(blk.formula);

      return (
        <div
          key={blk.id}
          className={`rounded-xl bg-[var(--bg-subtle)] p-3.5 space-y-2.5 ${spanClass} ${hiddenOverlayClass}`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <span className="text-xs font-semibold text-[var(--text-primary)]">
                {blk.label}
              </span>
              {blk.formula && (
                <span className="font-mono-num ml-1.5 text-[10px] text-[var(--text-muted)]">
                  ({hasDiceMax ? `média ~${baseMax}` : `base ${baseMax}`})
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="font-mono-num text-xs font-semibold text-[var(--text-primary)]">
                {state.current} / {totalMax}
              </span>
              {rollBtn}
            </div>
          </div>

          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface)]">
            <div
              className="h-full rounded-full bg-[var(--accent)] transition-all duration-200"
              style={{ width: `${pct}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const next = blk.allowNegative
                    ? state.current - 1
                    : Math.max(0, state.current - 1);
                  commitCustom({
                    resources: { ...cd.resources, [blk.key]: { ...state, current: next } },
                  });
                }}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]"
                aria-label={`Diminuir ${blk.label}`}
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <NumericDraftInput
                min={blk.allowNegative ? undefined : 0}
                fallbackValue={0}
                value={state.current}
                ariaLabel={blk.label}
                onCommit={(nextVal) =>
                  commitCustom({
                    resources: {
                      ...cd.resources,
                      [blk.key]: { ...state, current: nextVal },
                    },
                  })
                }
                className="font-mono-num w-20 rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-center text-sm font-semibold"
              />
              <button
                type="button"
                onClick={() =>
                  commitCustom({
                    resources: {
                      ...cd.resources,
                      [blk.key]: { ...state, current: state.current + 1 },
                    },
                  })
                }
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]"
                aria-label={`Aumentar ${blk.label}`}
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {hasDiceMax && blk.formula && (
                <button
                  type="button"
                  onClick={() => {
                    const rolled = evaluateDiceExpression(
                      blk.formula!,
                      ctx,
                      `${blk.label} (Máx)`
                    );
                    if (!rolled.error) {
                      const bonusDiff = rolled.total - baseMax;
                      commitCustom({
                        resources: {
                          ...cd.resources,
                          [blk.key]: { current: rolled.total, maxBonus: bonusDiff },
                        },
                      });
                      const entry: DiceRollEntry = {
                        id: uid(),
                        summary: rolled.summary,
                        result: rolled.total,
                        rolls: rolled.rolls,
                        sides: rolled.sides,
                        qty: rolled.qty,
                        mod: rolled.mod,
                      };
                      setLastInlineRoll(entry);
                      onRollDiceEntry?.(entry);
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--accent)] hover:text-[var(--accent-fg)] transition-colors"
                  title={`Rolar ${blk.formula} para definir o máximo`}
                >
                  <Dices className="h-3 w-3" />
                  <span>Rolar ({blk.formula})</span>
                </button>
              )}
              <div className="flex items-center gap-1 text-[11px] text-[var(--text-secondary)]">
                <span>Bônus máx:</span>
                <input
                  type="number"
                  value={state.maxBonus}
                  onChange={(e) =>
                    commitCustom({
                      resources: {
                        ...cd.resources,
                        [blk.key]: {
                          ...state,
                          maxBonus: Number(e.target.value) || 0,
                        },
                      },
                    })
                  }
                  className="font-mono-num w-14 rounded-lg bg-[var(--bg-surface)] px-2 py-1 text-center text-xs"
                />
              </div>
            </div>
          </div>
        </div>
      );
    }

    if (blk.kind === 'skill') {
      const rankVal = Number(
        cd.skills[blk.label] ?? cd.skills[blk.key] ?? blk.defaultValue ?? 0
      );
      const total = ctx.skillTotals[blk.key] ?? rankVal;
      const showTotal =
        Boolean(blk.attributeKey) || Boolean(blk.formula && blk.formula.trim());

      return (
        <div
          key={blk.id}
          className={`flex items-center justify-between gap-2.5 rounded-xl bg-[var(--bg-subtle)] px-3.5 py-2.5 ${spanClass} ${hiddenOverlayClass}`}
        >
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-1.5">
              <span className="truncate text-sm font-medium text-[var(--text-primary)]">
                {blk.label}
              </span>
              {blk.attributeKey && (
                <span className="font-mono-num shrink-0 text-[11px] text-[var(--text-muted)]">
                  ({blk.attributeKey})
                </span>
              )}
            </div>
            {showTotal && (
              <div className="font-mono-num text-[11px] text-[var(--text-secondary)]">
                Total: {total >= 0 ? `+${total}` : total}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <NumericDraftInput
              value={rankVal}
              fallbackValue={blk.defaultValue ?? 0}
              ariaLabel={blk.label}
              onCommit={(val) =>
                commitCustom({
                  skills: { ...cd.skills, [blk.label]: val },
                })
              }
              className="font-mono-num w-16 rounded-lg bg-[var(--bg-surface)] px-2 py-1 text-center text-sm font-semibold"
            />
            {rollBtn}
          </div>
        </div>
      );
    }

    if (blk.kind === 'tracker') {
      const maxCount = ctx.trackerMaxes[blk.key] ?? Math.max(1, Math.min(24, blk.max || 6));
      const style = blk.trackerStyle || 'pips';

      if (style === 'checks') {
        const rawArr = Array.isArray(cd.trackers?.[blk.key])
          ? (cd.trackers![blk.key] as boolean[])
          : Array.from({ length: maxCount }, (_, idx) => idx < (blk.defaultValue || 0));
        const checks = Array.from({ length: maxCount }, (_, idx) => Boolean(rawArr[idx]));
        const checkedCount = checks.filter(Boolean).length;

        return (
          <div
            key={blk.id}
            className={`rounded-xl bg-[var(--bg-subtle)] p-3.5 space-y-2 ${spanClass} ${hiddenOverlayClass}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--text-primary)]">
                {blk.label}
              </span>
              <span className="font-mono-num text-xs text-[var(--text-secondary)]">
                {checkedCount} / {maxCount}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {checks.map((on, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    const next = checks.map((v, i) => (i === idx ? !v : v));
                    commitCustom({
                      trackers: { ...(cd.trackers || {}), [blk.key]: next },
                    });
                  }}
                  aria-label={`${blk.label} ${idx + 1}`}
                  aria-pressed={on}
                  className={`flex h-7 w-7 items-center justify-center rounded-md border transition-colors ${
                    on
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                      : 'border-[var(--divider)] bg-[var(--bg-surface)] text-transparent hover:border-[var(--text-muted)]'
                  }`}
                >
                  <Check className="h-3.5 w-3.5" />
                </button>
              ))}
            </div>
          </div>
        );
      }

      const curVal =
        typeof cd.trackers?.[blk.key] === 'number'
          ? (cd.trackers![blk.key] as number)
          : Number(blk.defaultValue || 0);

      if (style === 'clock') {
        return (
          <div
            key={blk.id}
            className={`rounded-xl bg-[var(--bg-subtle)] p-3.5 space-y-2 ${spanClass} ${hiddenOverlayClass}`}
          >
            <div className="text-xs font-semibold text-[var(--text-primary)]">
              {blk.label}
            </div>
            <ProgressClock
              value={curVal}
              max={maxCount}
              label={blk.label}
              onChange={(next) =>
                commitCustom({
                  trackers: { ...(cd.trackers || {}), [blk.key]: next },
                })
              }
            />
          </div>
        );
      }

      // Pips style
      const safeVal = Math.max(0, Math.min(maxCount, curVal));
      return (
        <div
          key={blk.id}
          className={`rounded-xl bg-[var(--bg-subtle)] p-3.5 space-y-2 ${spanClass} ${hiddenOverlayClass}`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              {blk.label}
            </span>
            <div className="flex items-center gap-1.5">
              <span className="font-mono-num text-xs text-[var(--text-secondary)]">
                {safeVal} / {maxCount}
              </span>
              {safeVal > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    commitCustom({
                      trackers: { ...(cd.trackers || {}), [blk.key]: 0 },
                    })
                  }
                  className="rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  title="Zerar marcador"
                  aria-label="Zerar marcador"
                >
                  <RotateCcw className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {Array.from({ length: maxCount }, (_, idx) => {
              const filled = idx < safeVal;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    const next = idx + 1 === safeVal ? idx : idx + 1;
                    commitCustom({
                      trackers: { ...(cd.trackers || {}), [blk.key]: next },
                    });
                  }}
                  aria-label={`${blk.label} ${idx + 1} de ${maxCount}`}
                  className={`h-6 w-6 rounded-full border transition-colors ${
                    filled
                      ? 'border-[var(--accent)] bg-[var(--accent)]'
                      : 'border-[var(--divider)] bg-[var(--bg-surface)] hover:border-[var(--text-muted)]'
                  }`}
                />
              );
            })}
          </div>
        </div>
      );
    }

    if (blk.kind === 'field') {
      const fType = blk.fieldType || 'text';
      if (fType === 'checkbox') {
        const checked =
          cd.toggles && Object.prototype.hasOwnProperty.call(cd.toggles, blk.key)
            ? Boolean(cd.toggles[blk.key])
            : Boolean(blk.defaultBool);
        return (
          <div
            key={blk.id}
            className={`flex items-center justify-between gap-3 rounded-xl bg-[var(--bg-subtle)] px-3.5 py-2.5 ${spanClass} ${hiddenOverlayClass}`}
          >
            <div className="min-w-0">
              <div className="text-xs font-medium text-[var(--text-primary)]">
                {blk.label}
              </div>
              {blk.helpText && (
                <div className="text-[11px] text-[var(--text-muted)]">{blk.helpText}</div>
              )}
            </div>
            <Switch
              checked={checked}
              onChange={(next) =>
                commitCustom({
                  toggles: { ...(cd.toggles || {}), [blk.key]: next },
                })
              }
              label={blk.label}
            />
          </div>
        );
      }

      if (fType === 'select') {
        const opts = (blk.options || []).map((o) => ({ value: o, label: o }));
        const current = cd.fields[blk.key] ?? blk.defaultText ?? opts[0]?.value ?? '';
        return (
          <div key={blk.id} className={`${spanClass} ${hiddenOverlayClass}`}>
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              {blk.label}
            </label>
            <TonalSelect
              value={current}
              onChange={(val) =>
                commitCustom({ fields: { ...cd.fields, [blk.key]: val } })
              }
              options={opts}
              ariaLabel={blk.label}
              className="mt-1.5 w-full"
            />
          </div>
        );
      }

      if (fType === 'tags') {
        const raw = cd.fields[blk.key] || '';
        const tags = raw
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean);
        const draftVal = tagDrafts[blk.key] || '';
        const addTag = () => {
          const clean = draftVal.trim();
          if (!clean) return;
          if (!tags.includes(clean)) {
            commitCustom({
              fields: { ...cd.fields, [blk.key]: [...tags, clean].join(', ') },
            });
          }
          setTagDrafts((prev) => ({ ...prev, [blk.key]: '' }));
        };
        return (
          <div key={blk.id} className={`col-span-full ${hiddenOverlayClass}`}>
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              {blk.label}
            </label>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 rounded-xl bg-[var(--bg-subtle)] p-2.5">
              {tags.map((tg) => (
                <span
                  key={tg}
                  className="inline-flex items-center gap-1 rounded-md bg-[var(--bg-surface)] px-2 py-1 text-xs font-medium text-[var(--text-primary)]"
                >
                  {tg}
                  <button
                    type="button"
                    onClick={() =>
                      commitCustom({
                        fields: {
                          ...cd.fields,
                          [blk.key]: tags.filter((x) => x !== tg).join(', '),
                        },
                      })
                    }
                    className="text-[var(--text-muted)] hover:text-[var(--danger)]"
                    aria-label={`Remover ${tg}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
              <div className="flex min-w-[140px] flex-1 items-center gap-1">
                <input
                  type="text"
                  value={draftVal}
                  placeholder={blk.placeholder || 'Adicionar item e pressionar Enter...'}
                  onChange={(e) =>
                    setTagDrafts((prev) => ({ ...prev, [blk.key]: e.target.value }))
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addTag();
                    }
                  }}
                  className="min-w-0 flex-1 rounded-lg bg-[var(--bg-surface)] px-2.5 py-1 text-xs"
                />
                <button
                  type="button"
                  onClick={addTag}
                  className="rounded-lg bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]"
                >
                  +
                </button>
              </div>
            </div>
          </div>
        );
      }

      if (fType === 'textarea') {
        return (
          <div key={blk.id} className={`col-span-full ${hiddenOverlayClass}`}>
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              {blk.label}
            </label>
            <textarea
              rows={blk.rows || 3}
              value={cd.fields[blk.key] ?? blk.defaultText ?? ''}
              placeholder={blk.placeholder || ''}
              onChange={(e) =>
                commitCustom({ fields: { ...cd.fields, [blk.key]: e.target.value } })
              }
              className="mt-1.5 w-full rounded-lg px-3 py-2 text-sm"
            />
          </div>
        );
      }

      if (fType === 'number') {
        return (
          <div key={blk.id} className={`${spanClass} ${hiddenOverlayClass}`}>
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              {blk.label}
            </label>
            <input
              type="number"
              value={cd.fields[blk.key] ?? blk.defaultText ?? '0'}
              placeholder={blk.placeholder || '0'}
              onChange={(e) =>
                commitCustom({ fields: { ...cd.fields, [blk.key]: e.target.value } })
              }
              className="font-mono-num mt-1.5 w-full rounded-lg px-3 py-2 text-sm"
            />
          </div>
        );
      }

      return (
        <div key={blk.id} className={`${spanClass} ${hiddenOverlayClass}`}>
          <label className="block text-xs font-medium text-[var(--text-secondary)]">
            {blk.label}
          </label>
          <input
            type="text"
            value={cd.fields[blk.key] ?? blk.defaultText ?? ''}
            placeholder={blk.placeholder || ''}
            onChange={(e) =>
              commitCustom({ fields: { ...cd.fields, [blk.key]: e.target.value } })
            }
            className="mt-1.5 w-full rounded-lg px-3 py-2 text-sm"
          />
        </div>
      );
    }

    if (blk.kind === 'list') {
      const entries: CustomListEntry[] = cd.lists[blk.key] || [];
      const customCols = blk.columns && blk.columns.length > 0 ? blk.columns : null;
      const numericSums =
        customCols?.filter((col) => col.type === 'number').map((col) => ({
          label: col.label,
          total: entries.reduce(
            (sum, it) => sum + (Number(it.fields?.[col.key] ?? 0) || 0),
            0
          ),
        })) || [];

      return (
        <div key={blk.id} className={`col-span-full space-y-2.5 ${hiddenOverlayClass}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                {blk.label}
              </h3>
              {blk.helpText && (
                <p className="text-[11px] text-[var(--text-muted)]">{blk.helpText}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                const initFields: Record<string, string | number | boolean> = {};
                if (customCols) {
                  for (const col of customCols) {
                    if (col.type === 'number') initFields[col.key] = 0;
                    else if (col.type === 'checkbox') initFields[col.key] = false;
                    else initFields[col.key] = col.options?.[0] || '';
                  }
                }
                commitCustom({
                  lists: {
                    ...cd.lists,
                    [blk.key]: [
                      ...entries,
                      { id: uid(), title: '', value: '', notes: '', fields: initFields },
                    ],
                  },
                });
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]"
            >
              <Plus className="h-3.5 w-3.5" />
              Adicionar {blk.itemLabel || 'Item'}
            </button>
          </div>

          {entries.length === 0 ? (
            <p className="rounded-xl bg-[var(--bg-subtle)] px-3.5 py-4 text-xs text-[var(--text-muted)]">
              Nenhum registro ainda. Clique em Adicionar para incluir.
            </p>
          ) : (
            <div className="space-y-2.5">
              {entries.map((entry) => (
                <div
                  key={entry.id}
                  className="rounded-xl bg-[var(--bg-subtle)] p-3 space-y-2"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={entry.title}
                      placeholder={blk.itemLabel || 'Nome'}
                      onChange={(e) => {
                        const nextList = entries.map((x) =>
                          x.id === entry.id ? { ...x, title: e.target.value } : x
                        );
                        commitCustom({ lists: { ...cd.lists, [blk.key]: nextList } });
                      }}
                      className="min-w-[140px] flex-1 rounded-lg bg-[var(--bg-surface)] px-3 py-1.5 text-sm font-medium"
                    />
                    {!customCols && (
                      <input
                        type="text"
                        value={entry.value || ''}
                        placeholder="Valor / Custo"
                        onChange={(e) => {
                          const nextList = entries.map((x) =>
                            x.id === entry.id ? { ...x, value: e.target.value } : x
                          );
                          commitCustom({ lists: { ...cd.lists, [blk.key]: nextList } });
                        }}
                        className="w-28 shrink-0 rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                      />
                    )}
                    {blk.rollFormula && blk.rollFormula.trim() && (
                      <button
                        type="button"
                        onClick={() => {
                          const extra: Record<string, string | number | boolean> = {
                            item_value: entry.value || 0,
                            ...(entry.fields || {}),
                          };
                          triggerRoll(
                            entry.title || blk.itemLabel || blk.label,
                            blk.rollFormula!,
                            extra
                          );
                        }}
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--accent)] hover:text-[var(--accent-fg)]"
                        title={`Rolar ${blk.rollFormula}`}
                        aria-label="Rolar item"
                      >
                        <Dices className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const nextList = entries.filter((x) => x.id !== entry.id);
                        commitCustom({ lists: { ...cd.lists, [blk.key]: nextList } });
                      }}
                      className="shrink-0 rounded-lg p-1.5 text-[var(--danger)] hover:bg-[var(--danger-bg)]"
                      aria-label="Remover item"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {customCols && (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3">
                      {customCols.map((col) => {
                        const rawVal = entry.fields?.[col.key];
                        const updateCol = (val: string | number | boolean) => {
                          const nextList = entries.map((x) =>
                            x.id === entry.id
                              ? { ...x, fields: { ...(x.fields || {}), [col.key]: val } }
                              : x
                          );
                          commitCustom({ lists: { ...cd.lists, [blk.key]: nextList } });
                        };

                        if (col.type === 'checkbox') {
                          return (
                            <label
                              key={col.id}
                              className="flex items-center justify-between gap-2 rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                            >
                              <span className="truncate text-[var(--text-secondary)]">
                                {col.label}
                              </span>
                              <input
                                type="checkbox"
                                checked={Boolean(rawVal)}
                                onChange={(e) => updateCol(e.target.checked)}
                              />
                            </label>
                          );
                        }

                        if (col.type === 'select') {
                          const opts = (col.options || []).map((o) => ({
                            value: o,
                            label: o,
                          }));
                          return (
                            <div key={col.id}>
                              <span className="block text-[10px] text-[var(--text-muted)] mb-0.5">
                                {col.label}
                              </span>
                              <TonalSelect
                                value={String(rawVal ?? opts[0]?.value ?? '')}
                                onChange={(v) => updateCol(v)}
                                options={opts}
                                surface="surface"
                                size="xs"
                                className="w-full"
                              />
                            </div>
                          );
                        }

                        return (
                          <div key={col.id}>
                            <span className="block text-[10px] text-[var(--text-muted)] mb-0.5">
                              {col.label}
                            </span>
                            <input
                              type={col.type === 'number' ? 'number' : 'text'}
                              value={String(rawVal ?? (col.type === 'number' ? 0 : ''))}
                              onChange={(e) =>
                                updateCol(
                                  col.type === 'number'
                                    ? Number(e.target.value) || 0
                                    : e.target.value
                                )
                              }
                              className={`w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1 text-xs ${
                                col.type === 'number' ? 'font-mono-num' : ''
                              }`}
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {(blk.hasNotes ?? true) && (
                    <textarea
                      rows={2}
                      value={entry.notes || ''}
                      placeholder="Descrição ou efeito..."
                      onChange={(e) => {
                        const nextList = entries.map((x) =>
                          x.id === entry.id ? { ...x, notes: e.target.value } : x
                        );
                        commitCustom({ lists: { ...cd.lists, [blk.key]: nextList } });
                      }}
                      className="w-full rounded-lg bg-[var(--bg-surface)] px-3 py-1.5 text-xs"
                    />
                  )}
                </div>
              ))}
            </div>
          )}

          {numericSums.length > 0 && entries.length > 0 && (
            <div className="font-mono-num flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[var(--text-secondary)] px-1">
              {numericSums.map((s) => (
                <span key={s.label}>
                  Total {s.label}: <strong className="text-[var(--text-primary)]">{Math.round(s.total * 100) / 100}</strong>
                </span>
              ))}
            </div>
          )}
        </div>
      );
    }

    // Note block
    if (blk.staticContent) {
      return (
        <div
          key={blk.id}
          className={`col-span-full rounded-xl bg-[var(--bg-subtle)] p-4 text-xs leading-relaxed text-[var(--text-secondary)] ${hiddenOverlayClass}`}
        >
          <div className="font-semibold text-[var(--text-primary)] mb-1">{blk.label}</div>
          <div className="whitespace-pre-wrap">{blk.staticContent}</div>
        </div>
      );
    }

    const isPrimaryNotes = blk.key === 'notas' || blk.key === 'notes';
    return (
      <div key={blk.id} className={`col-span-full space-y-2 ${hiddenOverlayClass}`}>
        <label className="block text-sm font-semibold text-[var(--text-primary)]">
          {blk.label}
        </label>
        <textarea
          rows={blk.rows || 8}
          value={isPrimaryNotes ? cd.notes : cd.fields[blk.key] || ''}
          onChange={(e) =>
            isPrimaryNotes
              ? commitCustom({ notes: e.target.value })
              : commitCustom({ fields: { ...cd.fields, [blk.key]: e.target.value } })
          }
          placeholder={blk.placeholder || 'Anotações e histórico...'}
          className="w-full rounded-lg px-3 py-2.5 text-sm leading-relaxed"
        />
      </div>
    );
  };

  const renderSection = (sec: SystemSectionDef) => {
    const secVisible = evaluateCondition(sec.visibleIf, ctx, true);
    if (!secVisible && !showHiddenInPreview) return null;

    const visibleBlocks = (sec.blocks || []).filter((blk) => {
      if (showHiddenInPreview) return true;
      return evaluateCondition(blk.visibleIf, ctx, true);
    });
    if (visibleBlocks.length === 0 && !showHiddenInPreview) return null;

    const isCollapsed = Boolean(collapsedSections[sec.id]);
    const gridCols =
      sec.columns === 3
        ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
        : sec.columns === 2
        ? 'grid-cols-1 sm:grid-cols-2'
        : 'grid-cols-1';

    return (
      <section
        key={sec.id}
        className={`space-y-3 border-t border-[var(--divider)] pt-5 first:border-t-0 first:pt-0 ${
          !secVisible ? 'opacity-50' : ''
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              {sec.title}
              {!secVisible && (
                <span className="ml-2 text-[11px] font-normal text-[var(--text-muted)]">
                  (oculta por condição)
                </span>
              )}
            </h2>
            {sec.description && (
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                {sec.description}
              </p>
            )}
          </div>
          {sec.collapsible && (
            <button
              type="button"
              onClick={() =>
                setCollapsedSections((prev) => ({
                  ...prev,
                  [sec.id]: !prev[sec.id],
                }))
              }
              className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
              aria-label={isCollapsed ? 'Expandir seção' : 'Recolher seção'}
            >
              {isCollapsed ? (
                <ChevronDown className="h-4 w-4" />
              ) : (
                <ChevronUp className="h-4 w-4" />
              )}
            </button>
          )}
        </div>

        {!isCollapsed && (
          <div className={`grid gap-3 ${gridCols}`}>
            {visibleBlocks.map((blk) => {
              const bVis = evaluateCondition(blk.visibleIf, ctx, true);
              return renderBlock(blk, !bVis);
            })}
          </div>
        )}
      </section>
    );
  };

  const showIdentityHere =
    currentTab &&
    (currentTab.showIdentityHeader ||
      (!visibleTabs.some((t) => t.showIdentityHeader) &&
        visibleTabs[0]?.id === currentTab.id));

  return (
    <div className="min-w-0">
      {/* Inline roll feedback strip in preview mode */}
      {previewMode && lastInlineRoll && (
        <div className="mb-3 flex items-center justify-between gap-2 rounded-xl bg-[var(--bg-subtle)] px-3.5 py-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <Dices className="h-3.5 w-3.5 shrink-0 text-[var(--text-primary)]" />
            <span className="font-mono-num truncate text-[var(--text-primary)]">
              {lastInlineRoll.summary}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setLastInlineRoll(null)}
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] shrink-0"
            aria-label="Limpar rolagem"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Dynamic Tabs */}
      {visibleTabs.length > 0 && (
        <nav
          aria-label="Seções da ficha"
          className="flex items-center gap-1 overflow-x-auto no-scrollbar rounded-xl bg-[var(--bg-subtle)] p-1"
        >
          {visibleTabs.map((t) => {
            const condHidden = !evaluateCondition(t.visibleIf, ctx, true);
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTabId(t.id)}
                className={`rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  currentTab?.id === t.id
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                } ${condHidden ? 'opacity-50' : ''}`}
              >
                {t.label}
                {condHidden ? ' (oculta)' : ''}
              </button>
            );
          })}
        </nav>
      )}

      {/* Sheet Surface */}
      <div className="mt-4 rounded-2xl bg-[var(--bg-surface)] p-4 sm:p-6 space-y-6">
        {showIdentityHere && (
          <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
            {!previewMode && onSelectPortrait && (
              <div className="shrink-0">
                <span className="block text-xs font-medium text-[var(--text-secondary)]">
                  Retrato
                </span>
                <div className="relative mt-1.5 h-28 w-28 sm:h-32 sm:w-32 overflow-hidden rounded-2xl bg-[var(--bg-subtle)]">
                  <button
                    type="button"
                    onClick={() => portraitInputRef.current?.click()}
                    className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle-hover)] hover:text-[var(--text-primary)] transition-colors"
                  >
                    {c.portraitImage ? (
                      <img
                        src={c.portraitImage}
                        alt="Retrato"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <>
                        <ImagePlus className="h-5 w-5" />
                        <span className="text-[11px] font-medium">Adicionar</span>
                      </>
                    )}
                  </button>
                  {c.portraitImage && (
                    <button
                      type="button"
                      onClick={() => onChangeCharacter({ ...c, portraitImage: '' })}
                      className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-md bg-black/65 text-white hover:bg-black/85"
                      aria-label="Remover retrato"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <input
                  ref={portraitInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) onSelectPortrait(file);
                  }}
                />
              </div>
            )}

            <div className="grid min-w-0 flex-1 grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  Nome do Personagem
                </label>
                <input
                  type="text"
                  value={c.name}
                  onChange={(e) => onChangeCharacter({ ...c, name: e.target.value })}
                  placeholder="Nome do personagem"
                  className="mt-1 w-full rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  {schema.metaLabel || 'Arquétipo'}
                </label>
                <input
                  type="text"
                  value={cd.archetype}
                  onChange={(e) => commitCustom({ archetype: e.target.value })}
                  placeholder={schema.metaLabel}
                  className="mt-1 w-full rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  {schema.levelLabel || 'Nível'}
                </label>
                <input
                  type="number"
                  min={1}
                  value={c.level}
                  onChange={(e) =>
                    onChangeCharacter({
                      ...c,
                      level: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                  className="font-mono-num mt-1 w-full rounded-lg px-3 py-2 text-sm"
                />
              </div>
              {!previewMode && (
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    Jogador
                  </label>
                  <input
                    type="text"
                    value={c.player}
                    onChange={(e) => onChangeCharacter({ ...c, player: e.target.value })}
                    className="mt-1 w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {currentTab ? (
          currentTab.sections.length === 0 && !showIdentityHere ? (
            <p className="py-6 text-center text-xs text-[var(--text-muted)]">
              Esta aba ainda não tem seções configuradas.
            </p>
          ) : (
            <div
              className={`grid gap-6 ${
                currentTab.columns === 2 ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'
              }`}
            >
              {currentTab.sections.map(renderSection)}
            </div>
          )
        ) : (
          <p className="py-6 text-center text-xs text-[var(--text-muted)]">
            Nenhuma aba visível no momento. Adicione uma aba ou ajuste as condições de visibilidade.
          </p>
        )}

        {/* Quick Dice Shortcuts bar */}
        {schema.diceShortcuts && schema.diceShortcuts.length > 0 && (
          <div className="border-t border-[var(--divider)] pt-4">
            <span className="block text-[11px] font-medium text-[var(--text-secondary)] mb-2">
              Atalhos rápidos de rolagem ({plugin.name})
            </span>
            <div className="flex flex-wrap gap-1.5">
              {schema.diceShortcuts.map((sc) => {
                const expr =
                  sc.expression && sc.expression.trim()
                    ? sc.expression
                    : `${sc.qty}d${sc.sides}${
                        sc.modFormula && sc.modFormula !== '0'
                          ? ` + (${sc.modFormula})`
                          : ''
                      }`;
                return (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => triggerRoll(sc.label, expr)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--accent)] hover:text-[var(--accent-fg)] transition-colors"
                    title={expr}
                  >
                    <Dices className="h-3.5 w-3.5" />
                    <span>{sc.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

/* ---------- Top-Level Sheet Wrapper ---------- */

export const GenericSheet: React.FC<GenericSheetProps> = ({
  character: c,
  plugin,
  onChangeCharacter,
  onBack,
  onOpenDice,
  onRollDiceEntry,
  onNotify,
  onExportJSON,
  onOpenPrintPreview,
  onDeleteCharacter,
  onSelectPortrait,
  canSplit,
  isSplit,
  onToggleSplit,
  isExistingCharacter = false,
  onSaveDraft,
  hasUnsavedChanges = false,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [menuOpen]);

  const schema = useMemo(
    () => ensureV2Schema(plugin.systemSchema),
    [plugin.systemSchema]
  );
  const cd: CustomCharacterData = c.customData || buildInitialCustomData(schema, c.level);

  const metaParts = [
    plugin.name,
    cd.archetype || null,
    `${schema.levelLabel || 'Nível'} ${c.level}`,
  ].filter(Boolean);

  return (
    <div className="mx-auto w-full max-w-4xl pb-12">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
            aria-label="Voltar para lista"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>

          {c.portraitImage && (
            <img
              src={c.portraitImage}
              alt={c.name || 'Retrato'}
              className="h-11 w-11 shrink-0 rounded-xl object-cover"
            />
          )}

          <div className="min-w-0">
            <h1 className="truncate text-xl font-semibold tracking-tight text-[var(--text-primary)]">
              {c.name || 'Sem nome'}
            </h1>
            <p className="font-mono-num truncate text-xs text-[var(--text-secondary)]">
              {metaParts.join(' · ')}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {onSaveDraft && (
            <button
              type="button"
              onClick={onSaveDraft}
              disabled={isExistingCharacter && !hasUnsavedChanges}
              title={
                !isExistingCharacter
                  ? 'Salvar e concluir criação da ficha'
                  : hasUnsavedChanges
                  ? 'Salvar alterações da ficha'
                  : 'Nenhuma alteração pendente'
              }
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                !isExistingCharacter || hasUnsavedChanges
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]'
                  : 'bg-[var(--bg-subtle)] text-[var(--text-muted)] opacity-70 cursor-default'
              }`}
            >
              <Check className="h-3.5 w-3.5" />
              <span>{isExistingCharacter ? 'Salvar alterações' : 'Concluir Criação'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenDice}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors whitespace-nowrap"
          >
            <Dices className="h-4 w-4" />
            <span className="hidden sm:inline">Dados</span>
          </button>

          {(canSplit || isSplit) && (
            <button
              type="button"
              onClick={onToggleSplit}
              className={`hidden md:inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                isSplit
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                  : 'bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]'
              }`}
            >
              <Columns2 className="h-4 w-4" />
              <span>{isSplit ? 'Fechar divisão' : 'Dividir'}</span>
            </button>
          )}

          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
              aria-label="Mais ações"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>

            {menuOpen && (
              <div className="absolute right-0 top-11 z-30 w-48 rounded-xl bg-[var(--bg-surface)] p-1.5 shadow-xl">
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onExportJSON();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
                >
                  <Download className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                  Exportar JSON
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenPrintPreview();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
                >
                  <FileText className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                  Exportar PDF
                </button>
                <div className="my-1 h-px bg-[var(--divider)]" />
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onDeleteCharacter();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-bg)] transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Excluir personagem
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="mt-5">
        <DynamicSystemSheetBody
          character={c}
          plugin={plugin}
          schema={schema}
          onChangeCharacter={onChangeCharacter}
          onSelectPortrait={onSelectPortrait}
          onRollDiceEntry={onRollDiceEntry}
          onNotify={onNotify}
        />
      </div>
    </div>
  );
};
