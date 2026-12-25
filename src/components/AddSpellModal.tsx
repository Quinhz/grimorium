import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Search, Trash2, X } from 'lucide-react';
import { MAX_PERSONA_SPELLS, PERSONA_TYPES } from '../data/constants';
import { copySpell, newSpell } from '../utils/storage';
import { TonalSelect } from './TonalSelect';
import type { Spell } from '../types';

export interface SpellTargetSummary {
  name: string;
  spellsCount: number;
}

interface AddSpellModalProps {
  open: boolean;
  target: SpellTargetSummary | null;
  presets: Spell[];
  presetsLoading: boolean;
  customSpells: Spell[];
  onClose: () => void;
  onAddSpellToPersona: (spell: Spell) => void;
  onSaveCustomSpell: (spell: Spell) => void;
  onDeleteCustomSpell: (index: number) => void;
  onRequestConfirmDelete: (index: number, spellName: string) => void;
}

export const AddSpellModal: React.FC<AddSpellModalProps> = ({
  open,
  target,
  presets,
  presetsLoading,
  customSpells,
  onClose,
  onAddSpellToPersona,
  onSaveCustomSpell,
  onRequestConfirmDelete,
}) => {
  const [tab, setTab] = useState<'presets' | 'custom'>('presets');
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [tierFilter, setTierFilter] = useState('');
  const [draft, setDraft] = useState<Spell | null>(null);

  useEffect(() => {
    if (!open) {
      setDraft(null);
      setQuery('');
      setTypeFilter('');
      setTierFilter('');
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (draft) {
        setDraft(null);
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, draft, onClose]);

  const filteredPresets = useMemo(() => {
    const q = query.trim().toLowerCase();
    return presets.filter((s) => {
      if (typeFilter && s.type.toLowerCase() !== typeFilter.toLowerCase()) return false;
      if (tierFilter && String(s.tier) !== tierFilter) return false;
      if (!q) return true;
      return `${s.name} ${s.type} ${s.category} ${s.effect}`.toLowerCase().includes(q);
    });
  }, [presets, query, typeFilter, tierFilter]);

  const availableTiers = useMemo(() => {
    const set = new Set<number>();
    presets.forEach((s) => set.add(Number(s.tier) || 0));
    return Array.from(set).sort((a, b) => a - b);
  }, [presets]);

  if (!open || !target) return null;

  const isFull = target.spellsCount >= MAX_PERSONA_SPELLS;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Adicionar magia"
    >
      <div className="flex w-full max-w-xl flex-col rounded-xl bg-[var(--bg-surface)] p-6 shadow-2xl max-h-[88dvh]">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Adicionar Magia
            </h2>
            <p className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">
              {target.name || 'Persona sem nome'} ·{' '}
              <span className="font-mono-num">
                {target.spellsCount}/{MAX_PERSONA_SPELLS}
              </span>{' '}
              magias
            </p>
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

        {/* Segmented tabs */}
        <div className="mt-4 inline-flex w-full rounded-lg bg-[var(--bg-subtle)] p-1">
          <button
            type="button"
            onClick={() => {
              setTab('presets');
              setDraft(null);
            }}
            className={`flex-1 rounded-md py-1.5 text-xs font-medium transition-colors ${
              tab === 'presets'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Catálogo ({presets.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('custom');
              setDraft(null);
            }}
            className={`flex-1 rounded-md py-1.5 text-xs font-medium transition-colors ${
              tab === 'custom'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Minhas Magias ({customSpells.length})
          </button>
        </div>

        <div className="mt-4 flex-1 overflow-y-auto overscroll-contain pr-1">
          {tab === 'presets' ? (
            <div>
              {presetsLoading ? (
                <p className="py-8 text-center text-xs text-[var(--text-secondary)]">
                  Carregando catálogo de magias...
                </p>
              ) : presets.length === 0 ? (
                <div className="rounded-lg bg-[var(--bg-subtle)] p-5 text-center">
                  <p className="text-sm font-medium text-[var(--text-primary)]">
                    Nenhuma magia no catálogo
                  </p>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    Ative o catálogo nativo nos Plugins ou crie magias na aba Minhas Magias.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setTab('custom');
                      setDraft(newSpell());
                    }}
                    className="mt-3 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
                  >
                    Criar magia personalizada
                  </button>
                </div>
              ) : (
                <>
                  <div className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_130px_96px]">
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                      <input
                        type="text"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Buscar por nome, efeito..."
                        className="w-full rounded-lg py-2 pl-9 pr-3 text-xs"
                      />
                    </div>
                    <TonalSelect
                      value={typeFilter}
                      onChange={(val) => setTypeFilter(val)}
                      size="sm"
                      className="w-full"
                      options={[
                        { value: '', label: 'Todos tipos' },
                        ...PERSONA_TYPES.map((t) => ({ value: t, label: t })),
                      ]}
                    />
                    <TonalSelect
                      value={tierFilter}
                      onChange={(val) => setTierFilter(val)}
                      size="sm"
                      align="right"
                      className="font-mono-num w-full"
                      options={[
                        { value: '', label: 'Tiers' },
                        ...availableTiers.map((t) => ({
                          value: String(t),
                          label: `Tier ${t}`,
                        })),
                      ]}
                    />
                  </div>

                  <div className="divide-y divide-[var(--divider)]">
                    {filteredPresets.map((s, idx) => (
                      <div
                        key={`${s.name}-${s.type}-${idx}`}
                        className="flex items-start justify-between gap-3 py-3"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-[var(--text-primary)]">
                            {s.name || 'Sem nome'}
                          </div>
                          <div className="font-mono-num mt-0.5 text-xs text-[var(--text-secondary)]">
                            Tier {s.tier} · {s.type || '—'} · {s.category || '—'}
                          </div>
                          {s.effect && (
                            <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                              {s.effect}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={isFull}
                          onClick={() => onAddSpellToPersona(copySpell(s))}
                          className="shrink-0 rounded-lg bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] disabled:opacity-40 transition-colors"
                        >
                          Adicionar
                        </button>
                      </div>
                    ))}
                    {filteredPresets.length === 0 && (
                      <p className="py-6 text-center text-xs text-[var(--text-secondary)]">
                        Nenhuma magia encontrada para os filtros aplicados.
                      </p>
                    )}
                  </div>
                </>
              )}
            </div>
          ) : draft ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Nova Magia
                </h3>
                <button
                  type="button"
                  onClick={() => setDraft(null)}
                  className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  Voltar
                </button>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    Nome
                  </label>
                  <input
                    type="text"
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    placeholder="Ex.: Agi, Dia..."
                    className="mt-1 w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    Tipo
                  </label>
                  <input
                    type="text"
                    value={draft.type}
                    onChange={(e) => setDraft({ ...draft, type: e.target.value })}
                    placeholder="Ex.: Fogo, Cura..."
                    className="mt-1 w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    Categoria
                  </label>
                  <input
                    type="text"
                    value={draft.category}
                    onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                    placeholder="Ativa / Passiva"
                    className="mt-1 w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    Tier (custo PM)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.25"
                    value={draft.tier}
                    onChange={(e) =>
                      setDraft({ ...draft, tier: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className="font-mono-num mt-1 w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    Alcance
                  </label>
                  <input
                    type="text"
                    value={draft.range}
                    onChange={(e) => setDraft({ ...draft, range: e.target.value })}
                    className="mt-1 w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    Alvo
                  </label>
                  <input
                    type="text"
                    value={draft.target}
                    onChange={(e) => setDraft({ ...draft, target: e.target.value })}
                    className="mt-1 w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    Usos
                  </label>
                  <input
                    type="text"
                    value={draft.uses}
                    onChange={(e) => setDraft({ ...draft, uses: e.target.value })}
                    className="mt-1 w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    Reprimir
                  </label>
                  <input
                    type="text"
                    value={draft.repress}
                    onChange={(e) => setDraft({ ...draft, repress: e.target.value })}
                    className="mt-1 w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  Efeito
                </label>
                <textarea
                  rows={3}
                  value={draft.effect}
                  onChange={(e) => setDraft({ ...draft, effect: e.target.value })}
                  className="mt-1 w-full rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDraft(null)}
                  className="rounded-lg bg-[var(--bg-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const saved = copySpell(draft);
                    onSaveCustomSpell(saved);
                    if (!isFull) onAddSpellToPersona(copySpell(saved));
                    setDraft(null);
                  }}
                  className="rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
                >
                  Salvar e adicionar
                </button>
              </div>
            </div>
          ) : (
            <div>
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs text-[var(--text-secondary)]">
                  Biblioteca pessoal salva localmente
                </span>
                <button
                  type="button"
                  onClick={() => setDraft(newSpell())}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Nova Magia
                </button>
              </div>

              {customSpells.length === 0 ? (
                <div className="rounded-lg bg-[var(--bg-subtle)] p-6 text-center">
                  <p className="text-xs text-[var(--text-secondary)]">
                    Você ainda não salvou nenhuma magia personalizada.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[var(--divider)]">
                  {customSpells.map((s, idx) => (
                    <div
                      key={`${s.name}-${idx}`}
                      className="flex items-start justify-between gap-3 py-3"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[var(--text-primary)]">
                          {s.name || 'Sem nome'}
                        </div>
                        <div className="font-mono-num mt-0.5 text-xs text-[var(--text-secondary)]">
                          Tier {s.tier || 0} · {s.type || '—'}
                          {s.category ? ` · ${s.category}` : ''}
                        </div>
                        {s.effect && (
                          <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                            {s.effect}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isFull}
                          onClick={() => onAddSpellToPersona(copySpell(s))}
                          className="rounded-lg bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] disabled:opacity-40 transition-colors"
                        >
                          Usar
                        </button>
                        <button
                          type="button"
                          onClick={() => onRequestConfirmDelete(idx, s.name)}
                          className="rounded-lg p-1.5 text-[var(--danger)] hover:bg-[var(--danger-bg)] transition-colors"
                          aria-label="Excluir magia"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
