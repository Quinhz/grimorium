import React, { useEffect, useMemo, useState } from 'react';
import { Dices, X } from 'lucide-react';
import { CORE_GRIMORIO_PLUGIN_ID } from '../data/constants';
import { ensureV2Schema } from '../data/plugins';
import { buildSystemContext, evaluateDiceExpression } from '../utils/systemEngine';
import type { Character, DiceRollEntry, PluginDefinition } from '../types';

interface DiceModalProps {
  open: boolean;
  onClose: () => void;
  history: DiceRollEntry[];
  onRoll: (entry: DiceRollEntry) => void;
  activeCharacter?: Character | null;
  activePlugin?: PluginDefinition | null;
}

const DICE_TYPES = [4, 6, 8, 10, 12, 20, 100];

export const DiceModal: React.FC<DiceModalProps> = ({
  open,
  onClose,
  history,
  onRoll,
  activeCharacter,
  activePlugin,
}) => {
  const [sides, setSides] = useState(6);
  const [qty, setQty] = useState(1);
  const [mod, setMod] = useState(0);
  const [exprInput, setExprInput] = useState('');
  const [exprError, setExprError] = useState<string | null>(null);
  const [lastRoll, setLastRoll] = useState<DiceRollEntry | null>(history[0] ?? null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const isCustomSystem = Boolean(
    activeCharacter?.systemId &&
      activeCharacter.systemId !== CORE_GRIMORIO_PLUGIN_ID &&
      activePlugin?.systemSchema
  );

  const customCtx = useMemo(() => {
    if (!isCustomSystem || !activePlugin?.systemSchema || !activeCharacter) return null;
    const v2 = ensureV2Schema(activePlugin.systemSchema);
    return buildSystemContext(v2, activeCharacter.customData, activeCharacter);
  }, [isCustomSystem, activePlugin, activeCharacter]);

  if (!open) return null;

  const rollExpression = (expression: string, labelPrefix?: string) => {
    const ctx =
      customCtx ||
      buildSystemContext(
        {
          metaLabel: '',
          levelLabel: '',
          attributes: [],
          resources: [],
          skills: [],
          fields: [],
          lists: [],
          diceShortcuts: [],
        },
        undefined,
        {
          level: activeCharacter?.level || 1,
          name: activeCharacter?.name || '',
          class: activeCharacter?.class || '',
        }
      );
    const res = evaluateDiceExpression(expression, ctx, labelPrefix);
    if (res.error) {
      setExprError(res.error);
      return;
    }
    setExprError(null);
    const entry: DiceRollEntry = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      summary: res.summary,
      result: res.total,
      rolls: res.keptRolls.length > 0 ? res.keptRolls : res.rolls,
      sides: res.sides,
      qty: res.qty,
      mod: res.mod,
    };
    setLastRoll(entry);
    onRoll(entry);
  };

  const rollDice = (rQty: number, rSides: number, rMod: number, labelPrefix?: string) => {
    const safeQty = Math.max(1, Math.min(100, Number(rQty) || 1));
    const safeMod = Number(rMod) || 0;
    const rolls: number[] = [];
    let total = 0;
    for (let i = 0; i < safeQty; i++) {
      const r = Math.floor(Math.random() * rSides) + 1;
      rolls.push(r);
      total += r;
    }
    const result = total + safeMod;
    const modStr = safeMod === 0 ? '' : safeMod > 0 ? `+${safeMod}` : String(safeMod);
    const expr =
      safeQty > 1
        ? `${safeQty}d${rSides}${modStr} = ${result} [${rolls.join(', ')}]`
        : `1d${rSides}${modStr} = ${result}`;
    const summary = labelPrefix ? `${labelPrefix} · ${expr}` : expr;

    const entry: DiceRollEntry = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      summary,
      result,
      rolls,
      sides: rSides,
      qty: safeQty,
      mod: safeMod,
    };
    setLastRoll(entry);
    onRoll(entry);
  };

  const rollRiskDie = (rSides: 4 | 6) => {
    const pos = Math.floor(Math.random() * rSides) + 1;
    const neg = Math.floor(Math.random() * rSides) + 1;
    const net = pos - neg;
    const signStr = net > 0 ? `+${net}` : String(net);
    const entry: DiceRollEntry = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      summary: `Arriscar d${rSides} · +${pos} −${neg} = ${signStr}`,
      result: net,
      rolls: [pos, -neg],
      sides: rSides,
      qty: 2,
      mod: 0,
    };
    setLastRoll(entry);
    onRoll(entry);
  };

  const grimorioFatigue =
    activeCharacter && Number(activeCharacter.energia.current ?? 0) < 0
      ? Math.floor(Math.abs(Number(activeCharacter.energia.current ?? 0)) / 2)
      : 0;
  const effAgi = Math.max(1, Number(activeCharacter?.attributes.AGI ?? 1) - grimorioFatigue);
  const effTec = Math.max(1, Number(activeCharacter?.attributes.TEC ?? 1) - 0);
  const effSor = Math.max(1, Number(activeCharacter?.attributes.SOR ?? 1));
  const iniBonus = Number(activeCharacter?.iniciativaBonus ?? 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Rolar dados"
    >
      <div className="w-full max-w-md rounded-xl bg-[var(--bg-surface)] p-6 shadow-2xl max-h-[90dvh] overflow-y-auto overscroll-contain">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Dices className="h-4 w-4 text-[var(--text-secondary)]" />
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Rolar Dados
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
            aria-label="Fechar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* System Quick Rolls */}
        {isCustomSystem && activePlugin?.systemSchema?.diceShortcuts?.length ? (
          <div className="mt-4">
            <span className="block text-xs font-medium text-[var(--text-secondary)]">
              Atalhos · {activePlugin.name}
            </span>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {activePlugin.systemSchema.diceShortcuts.map((sc) => {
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
                    onClick={() => rollExpression(expr, sc.label)}
                    title={expr}
                    className="rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
                  >
                    {sc.label}
                  </button>
                );
              })}
            </div>
          </div>
        ) : !isCustomSystem ? (
          <div className="mt-4">
            <span className="block text-xs font-medium text-[var(--text-secondary)]">
              Atalhos · Grimório{activeCharacter?.name ? ` (${activeCharacter.name})` : ''}
            </span>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => rollDice(1, 12, effAgi + iniBonus, 'Iniciativa')}
                className="rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
              >
                Iniciativa
              </button>
              <button
                type="button"
                onClick={() => rollDice(effTec, 6, 0, 'Acerto')}
                className="rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
              >
                Acerto ({effTec}d6)
              </button>
              <button
                type="button"
                onClick={() => rollDice(effAgi, 6, 0, 'Esquiva')}
                className="rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
              >
                Esquiva ({effAgi}d6)
              </button>
              <button
                type="button"
                onClick={() => rollRiskDie(4)}
                className="rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
              >
                Arriscar d4
              </button>
              <button
                type="button"
                onClick={() => rollRiskDie(6)}
                className="rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
              >
                Arriscar d6
              </button>
              <button
                type="button"
                onClick={() => rollDice(1, 10, 0, 'Crítico')}
                className="rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
              >
                Crítico 1d10
              </button>
              <button
                type="button"
                onClick={() => rollDice(effSor, 12, 0, 'Crítico SORd12')}
                className="rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
              >
                Status ({effSor}d12)
              </button>
              <button
                type="button"
                onClick={() => rollDice(1, 12, 0, 'Porta da Morte')}
                className="rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
              >
                Porta da Morte
              </button>
            </div>
          </div>
        ) : null}

        <div className="mt-5">
          <span className="block text-xs font-medium text-[var(--text-secondary)]">
            Tipo de dado
          </span>
          <div className="mt-2 grid grid-cols-4 gap-1.5 sm:grid-cols-7">
            {DICE_TYPES.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setSides(d)}
                className={`font-mono-num rounded-lg py-2 text-xs font-medium transition-colors ${
                  sides === d
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]'
                }`}
              >
                d{d}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="dice-qty-input"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Quantidade
            </label>
            <input
              id="dice-qty-input"
              type="number"
              min={1}
              max={100}
              value={qty}
              onChange={(e) => setQty(Math.max(1, Math.min(100, Number(e.target.value) || 1)))}
              className="font-mono-num mt-1.5 w-full rounded-lg px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label
              htmlFor="dice-mod-input"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Modificador (+ / -)
            </label>
            <input
              id="dice-mod-input"
              type="number"
              value={mod}
              onChange={(e) => setMod(Number(e.target.value) || 0)}
              className="font-mono-num mt-1.5 w-full rounded-lg px-3 py-2 text-sm"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={() => rollDice(qty, sides, mod)}
          className="mt-4 w-full rounded-lg bg-[var(--accent)] py-2.5 text-sm font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
        >
          Rolar {qty}d{sides}
          {mod !== 0 ? (mod > 0 ? `+${mod}` : mod) : ''}
        </button>

        {/* Freeform Dice Formula Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (exprInput.trim()) rollExpression(exprInput.trim());
          }}
          className="mt-3 flex items-center gap-1.5"
        >
          <input
            type="text"
            value={exprInput}
            onChange={(e) => {
              setExprInput(e.target.value);
              if (exprError) setExprError(null);
            }}
            placeholder="Fórmula livre (ex: 1d6+6 ou 2d20kh1+@FOR)"
            className="font-mono-num min-w-0 flex-1 rounded-lg px-3 py-1.5 text-xs"
          />
          <button
            type="submit"
            disabled={!exprInput.trim()}
            className="shrink-0 rounded-lg bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] disabled:opacity-45"
          >
            Rolar
          </button>
        </form>
        {exprError && (
          <p className="mt-1 text-[11px] text-[var(--danger)]">{exprError}</p>
        )}

        <div className="mt-4 rounded-lg bg-[var(--bg-subtle)] px-4 py-5 text-center">
          {lastRoll ? (
            <>
              <div className="font-mono-num text-3xl font-semibold text-[var(--text-primary)]">
                {lastRoll.result}
              </div>
              <div className="font-mono-num mt-1 text-xs text-[var(--text-secondary)]">
                {lastRoll.summary}
              </div>
            </>
          ) : (
            <p className="text-xs text-[var(--text-secondary)]">
              Escolha os dados e clique em Rolar.
            </p>
          )}
        </div>

        {history.length > 0 && (
          <div className="mt-5">
            <h3 className="text-xs font-medium text-[var(--text-secondary)]">
              Histórico recente
            </h3>
            <div className="mt-2 max-h-36 overflow-y-auto divide-y divide-[var(--divider)]">
              {history.map((item) => (
                <div
                  key={item.id}
                  className="font-mono-num flex items-center justify-between py-1.5 text-xs text-[var(--text-secondary)]"
                >
                  <span className="truncate pr-2">{item.summary}</span>
                  <span className="font-semibold text-[var(--text-primary)] shrink-0">
                    {item.result}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
