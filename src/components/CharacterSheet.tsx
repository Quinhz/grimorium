import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Columns2,
  Dices,
  Download,
  FileText,
  ImagePlus,
  MoreHorizontal,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  ARCANA_OPTIONS,
  ATTR_INFO,
  CLASSES,
  MAX_PERSONA_SPELLS,
  PERSONA_TYPES,
  RESISTANCE_TYPES,
  SHEET_TABS,
  SOCIAL_SKILLS,
  SOCIAL_TIER_ROMAN,
  calculateShadowEssenceBasePm,
  getNextLevelXp,
  getPersonaSlotHint,
  getSocialSkillDefaultTitle,
  getSocialSkillTier,
  isDefaultSocialTitle,
} from '../data/constants';
import { defaultShadowEssence, newPersona, recalcCharacter } from '../utils/storage';
import { TonalSelect } from './TonalSelect';
import { NumericDraftInput } from './NumericDraftInput';
import type {
  Character,
  CharacterAttributes,
  Persona,
  ShadowEssence,
  SheetTabId,
  SocialSkillName,
} from '../types';

interface CharacterSheetProps {
  character: Character;
  activeTab: SheetTabId;
  onChangeTab: (tab: SheetTabId) => void;
  onChangeCharacter: (updated: Character) => void;
  onBack: () => void;
  onOpenDice: () => void;
  onExportJSON: () => void;
  onOpenPrintPreview: () => void;
  onDeleteCharacter: () => void;
  onSelectPortrait: (file: File) => void;
  onOpenAddSpell: (personaIndex: number) => void;
  onNotify: (msg: string) => void;
  onRequestConfirm: (title: string, message: string, onConfirm: () => void) => void;
  canSplit: boolean;
  isSplit: boolean;
  onToggleSplit: () => void;
  isExistingCharacter?: boolean;
  onSaveDraft?: () => void;
  hasUnsavedChanges?: boolean;
}

export const CharacterSheet: React.FC<CharacterSheetProps> = ({
  character: c,
  activeTab,
  onChangeTab,
  onChangeCharacter,
  onBack,
  onOpenDice,
  onExportJSON,
  onOpenPrintPreview,
  onDeleteCharacter,
  onSelectPortrait,
  onOpenAddSpell,
  onNotify,
  onRequestConfirm,
  canSplit,
  isSplit,
  onToggleSplit,
  isExistingCharacter = false,
  onSaveDraft,
  hasUnsavedChanges = false,
}) => {
  const portraitInputRef = useRef<HTMLInputElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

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

  const commit = (next: Character) => {
    onChangeCharacter(recalcCharacter(next));
  };

  const updatePersona = (idx: number, patch: Partial<Persona>) => {
    const personas = c.personas.map((p, i) => (i === idx ? { ...p, ...patch } : p));
    commit({ ...c, personas });
  };

  const updateShadowEssence = (patch: Partial<ShadowEssence>) => {
    const current = c.shadowEssence || defaultShadowEssence();
    commit({ ...c, shadowEssence: { ...current, ...patch } });
  };

  const attrSum = Object.values(c.attributes).reduce((a, b) => a + Number(b || 0), 0);
  const attrRemaining = 18 - attrSum;
  const overAttr = Object.entries(c.attributes)
    .filter(([, v]) => Number(v) > 5)
    .map(([k]) => k);

  const socSum = Object.values(c.social).reduce((a, b) => a + Number(b || 0), 0);
  const socRemaining = 7 - socSum;

  const energiaCurrent = Number(c.energia.current ?? 0);
  const fatiguePenalty = energiaCurrent < 0 ? Math.floor(Math.abs(energiaCurrent) / 2) : 0;
  const effectiveAgi = Number(c.attributes.AGI || 0) - fatiguePenalty;
  const effectiveVit = Number(c.attributes.VIT || 0) - fatiguePenalty;
  const movementSpaces = Math.max(0, effectiveAgi + 3);
  const nextLevelXp = getNextLevelXp(c.level);

  const metaParts = [c.class || 'Sem classe', `Nv. ${c.level}`, c.arcana || null].filter(Boolean);

  return (
    <div className="mx-auto w-full max-w-4xl pb-12">
      {/* Top Action & Title Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
            aria-label="Voltar para lista"
            title="Voltar para lista"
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
            title="Rolar dados"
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
              title={isSplit ? 'Fechar modo dividido' : 'Abrir modo dividido'}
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
              title="Mais ações"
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

      {/* Horizontal Single-Row Tabs */}
      <nav
        aria-label="Seções da ficha"
        className="mt-5 flex items-center gap-1 overflow-x-auto no-scrollbar rounded-xl bg-[var(--bg-subtle)] p-1"
      >
        {SHEET_TABS.map((t) => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onChangeTab(t.id)}
              className={`rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </nav>

      {/* Main Sheet Surface */}
      <div className="mt-4 rounded-2xl bg-[var(--bg-surface)] p-5 sm:p-7">
        {/* TAB: IDENTIDADE */}
        {activeTab === 'identidade' && (
          <div className="space-y-6">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Identidade
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Informações principais do personagem e jogador.
              </p>
            </div>

            <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
              {/* Portrait Uploader */}
              <div className="shrink-0">
                <span className="block text-xs font-medium text-[var(--text-secondary)]">
                  Retrato
                </span>
                <div className="relative mt-1.5 h-32 w-32 overflow-hidden rounded-2xl bg-[var(--bg-subtle)]">
                  <button
                    type="button"
                    onClick={() => portraitInputRef.current?.click()}
                    className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle-hover)] hover:text-[var(--text-primary)] transition-colors"
                    title={c.portraitImage ? 'Trocar imagem' : 'Adicionar imagem'}
                  >
                    {c.portraitImage ? (
                      <img
                        src={c.portraitImage}
                        alt="Retrato do personagem"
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
                      onClick={() =>
                        onRequestConfirm(
                          'Remover retrato',
                          'Deseja remover a imagem deste personagem?',
                          () => commit({ ...c, portraitImage: '' })
                        )
                      }
                      className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-md bg-black/65 text-white hover:bg-black/85 transition-colors"
                      aria-label="Remover retrato"
                      title="Remover retrato"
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

              {/* Core Fields */}
              <div className="grid min-w-0 flex-1 grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    Personagem
                  </label>
                  <input
                    type="text"
                    value={c.name}
                    onChange={(e) => commit({ ...c, name: e.target.value })}
                    placeholder="Nome do seu personagem"
                    className="mt-1.5 w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    Classe
                  </label>
                  <TonalSelect
                    value={c.class}
                    onChange={(val) => commit({ ...c, class: val })}
                    size="md"
                    className="mt-1.5 w-full"
                    options={[
                      { value: '', label: '—' },
                      ...CLASSES.map((cls) => ({ value: cls, label: cls })),
                    ]}
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    Nível (Nv.)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={c.level}
                    onChange={(e) =>
                      commit({ ...c, level: Math.max(1, Number(e.target.value) || 1) })
                    }
                    className="font-mono-num mt-1.5 w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <label className="block text-xs font-medium text-[var(--text-secondary)]">
                      Experiência (XP)
                    </label>
                    {nextLevelXp !== null && (
                      <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
                        Nv. {c.level + 1}: {nextLevelXp}
                      </span>
                    )}
                  </div>
                  <input
                    type="number"
                    min={0}
                    value={c.xp ?? 0}
                    onChange={(e) =>
                      commit({ ...c, xp: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className="font-mono-num mt-1.5 w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    Arcana
                  </label>
                  <TonalSelect
                    value={c.arcana}
                    onChange={(val) => commit({ ...c, arcana: val })}
                    size="md"
                    className="mt-1.5 w-full"
                    options={ARCANA_OPTIONS.map((a) => ({ value: a, label: a || '—' }))}
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    Jogador
                  </label>
                  <input
                    type="text"
                    value={c.player}
                    onChange={(e) => commit({ ...c, player: e.target.value })}
                    placeholder="Seu nome"
                    className="mt-1.5 w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB: ATRIBUTOS */}
        {activeTab === 'atributos' && (
          <div className="space-y-8">
            <section>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-[var(--text-primary)]">
                    Atributos
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                    {c.creationMode
                      ? 'Distribua exatamente 18 pontos (mínimo 1, máximo 5 por atributo).'
                      : 'Valores editáveis livremente após a criação.'}
                  </p>
                </div>
                <div className="font-mono-num text-xs">
                  <span className="text-[var(--text-secondary)]">Total: </span>
                  <span className="font-semibold text-[var(--text-primary)]">{attrSum}</span>
                  {c.creationMode && (
                    <>
                      <span className="text-[var(--text-secondary)]"> / 18 · Restante: </span>
                      <span
                        className={`font-semibold ${
                          attrRemaining === 0 ? 'text-[var(--ok)]' : 'text-[var(--danger)]'
                        }`}
                      >
                        {attrRemaining}
                      </span>
                    </>
                  )}
                </div>
              </div>

              {c.creationMode && (overAttr.length > 0 || attrSum !== 18) && (
                <div className="mt-3 rounded-lg bg-[var(--warn-bg)] px-3.5 py-2.5 text-xs text-[var(--warn)]">
                  Em criação: distribua 18 pontos (máximo 5 por atributo).
                  {overAttr.length > 0 ? ` Acima de 5: ${overAttr.join(', ')}.` : ''}
                </div>
              )}

              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {ATTR_INFO.map(([key, label]) => (
                  <div key={key} className="rounded-xl bg-[var(--bg-subtle)] p-3">
                    <div className="flex items-baseline justify-between">
                      <span className="text-xs font-semibold text-[var(--text-primary)]">
                        {key}
                      </span>
                      <span className="text-[11px] text-[var(--text-secondary)]">{label}</span>
                    </div>
                    <NumericDraftInput
                      min={c.creationMode ? 1 : undefined}
                      fallbackValue={c.creationMode ? 1 : 0}
                      value={c.attributes[key]}
                      ariaLabel={`${key} ${label}`}
                      onCommit={(val) => {
                        const nextAttrs: CharacterAttributes = {
                          ...c.attributes,
                          [key]: val,
                        };
                        commit({ ...c, attributes: nextAttrs });
                      }}
                      className="font-mono-num mt-2 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-center text-lg font-semibold"
                    />
                  </div>
                ))}
              </div>
            </section>

            <hr className="border-[var(--divider)]" />

            <section>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Valores Derivados e Combate
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                PV máx = 25 + ((5 + VIT) × Nv.) · Energia máx = VIT + ⌊Nv./2⌋ · Movimento = AGI + 3 espaços · Iniciativa = 1d12 + AGI + bônus
              </p>

              {fatiguePenalty > 0 && (
                <div className="mt-3 rounded-lg bg-[var(--warn-bg)] px-3.5 py-2.5 text-xs text-[var(--warn)]">
                  Energia negativa ({energiaCurrent}): penalidade de fadiga de −{fatiguePenalty} em VIT (efetivo {effectiveVit}) e AGI (efetivo {effectiveAgi}).
                </div>
              )}

              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div className="rounded-xl bg-[var(--bg-subtle)] p-3.5">
                  <span className="block text-xs font-medium text-[var(--text-secondary)]">
                    Pontos de Vida (PV)
                  </span>
                  <div className="mt-2 flex items-center gap-2">
                    <input
                      type="number"
                      min={c.creationMode ? 0 : undefined}
                      value={c.pv.current}
                      onChange={(e) => {
                        const raw = Number(e.target.value);
                        const val = Number.isNaN(raw) ? 0 : c.creationMode ? Math.max(0, raw) : raw;
                        commit({ ...c, pv: { ...c.pv, current: val } });
                      }}
                      className="font-mono-num w-24 rounded-lg bg-[var(--bg-surface)] px-3 py-1.5 text-sm font-semibold"
                    />
                    <span className="font-mono-num text-sm text-[var(--text-secondary)]">
                      / {c.pv.max}
                    </span>
                  </div>
                </div>

                <div className="rounded-xl bg-[var(--bg-subtle)] p-3.5">
                  <span className="block text-xs font-medium text-[var(--text-secondary)]">
                    Energia
                  </span>
                  <div className="mt-2 flex items-center gap-2">
                    <input
                      type="number"
                      min={c.creationMode ? 0 : undefined}
                      value={c.energia.current}
                      onChange={(e) => {
                        const raw = Number(e.target.value);
                        const val = Number.isNaN(raw) ? 0 : c.creationMode ? Math.max(0, raw) : raw;
                        commit({
                          ...c,
                          energia: { ...c.energia, current: val },
                        });
                      }}
                      className="font-mono-num w-24 rounded-lg bg-[var(--bg-surface)] px-3 py-1.5 text-sm font-semibold"
                    />
                    <span className="font-mono-num text-sm text-[var(--text-secondary)]">
                      / {c.energia.max}
                    </span>
                  </div>
                </div>

                <div className="rounded-xl bg-[var(--bg-subtle)] p-3.5">
                  <span className="block text-xs font-medium text-[var(--text-secondary)]">
                    Iniciativa e Movimento
                  </span>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        value={c.iniciativaBonus}
                        onChange={(e) =>
                          commit({ ...c, iniciativaBonus: Number(e.target.value) || 0 })
                        }
                        className="font-mono-num w-20 rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-sm"
                        title="Bônus de iniciativa"
                      />
                      <span className="font-mono-num text-xs font-semibold text-[var(--text-primary)]">
                        Ini {effectiveAgi + Number(c.iniciativaBonus || 0)}
                      </span>
                    </div>
                    <span className="font-mono-num text-xs text-[var(--text-secondary)]">
                      Mov {movementSpaces} esp.
                    </span>
                  </div>
                </div>

                <div className="rounded-xl bg-[var(--bg-subtle)] p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[var(--text-secondary)]">
                      Cargas de Sorte
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        commit({ ...c, luckCharges: Math.max(0, Number(c.attributes.SOR || 0)) })
                      }
                      className="text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                      title="Restaurar para o valor de Sorte"
                    >
                      Igualar SOR ({c.attributes.SOR})
                    </button>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      value={c.luckCharges ?? c.attributes.SOR}
                      onChange={(e) =>
                        commit({
                          ...c,
                          luckCharges: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="font-mono-num w-24 rounded-lg bg-[var(--bg-surface)] px-3 py-1.5 text-sm font-semibold"
                    />
                  </div>
                </div>

                <div className="rounded-xl bg-[var(--bg-subtle)] p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[var(--text-secondary)]">
                      Portas da Morte
                    </span>
                    <span className="font-mono-num text-[11px] text-[var(--text-secondary)]">
                      {c.deathDoors ?? 3}/3
                    </span>
                  </div>
                  <div className="mt-2.5 flex items-center gap-2">
                    {[1, 2, 3].map((slot) => {
                      const active = (c.deathDoors ?? 3) >= slot;
                      return (
                        <button
                          key={slot}
                          type="button"
                          onClick={() => {
                            const cur = c.deathDoors ?? 3;
                            commit({
                              ...c,
                              deathDoors: cur === slot ? slot - 1 : slot,
                            });
                          }}
                          className={`flex-1 rounded-lg py-1.5 text-xs font-medium transition-colors ${
                            active
                              ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                              : 'bg-[var(--bg-surface)] text-[var(--danger)]'
                          }`}
                        >
                          {active ? 'Intacta' : 'Perdida'}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-secondary)]">
                      RD
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={c.rd}
                      onChange={(e) =>
                        commit({ ...c, rd: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="font-mono-num mt-1.5 w-full rounded-lg px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-secondary)]">
                      Pts. Aspecto
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={c.ptsAspec}
                      onChange={(e) =>
                        commit({ ...c, ptsAspec: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="font-mono-num mt-1.5 w-full rounded-lg px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                {!c.creationMode && (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-[var(--text-secondary)]">
                        PV Máx. Bônus
                      </label>
                      <input
                        type="number"
                        value={c.pv.maxBonus}
                        onChange={(e) =>
                          commit({
                            ...c,
                            pv: { ...c.pv, maxBonus: Number(e.target.value) || 0 },
                          })
                        }
                        className="font-mono-num mt-1.5 w-full rounded-lg px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[var(--text-secondary)]">
                        Energia Máx. Bônus
                      </label>
                      <input
                        type="number"
                        value={c.energia.maxBonus}
                        onChange={(e) =>
                          commit({
                            ...c,
                            energia: { ...c.energia, maxBonus: Number(e.target.value) || 0 },
                          })
                        }
                        className="font-mono-num mt-1.5 w-full rounded-lg px-3 py-2 text-sm"
                      />
                    </div>
                  </>
                )}
              </div>
            </section>
          </div>
        )}

        {/* TAB: ASPECTOS */}
        {activeTab === 'aspectos' && (
          <div className="space-y-5">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Aspectos e Convicção
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Motivação central e traços de personalidade do personagem.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                Convicção
              </label>
              <textarea
                rows={3}
                value={c.conviction}
                onChange={(e) => commit({ ...c, conviction: e.target.value })}
                placeholder="Qual convicção move o personagem?"
                className="mt-1.5 w-full rounded-lg px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {c.aspects.map((asp, i) => (
                <div key={i}>
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    Aspecto Livre {i + 1}
                  </label>
                  <input
                    type="text"
                    value={asp}
                    onChange={(e) => {
                      const next: [string, string, string, string] = [...c.aspects] as [
                        string,
                        string,
                        string,
                        string,
                      ];
                      next[i] = e.target.value;
                      commit({ ...c, aspects: next });
                    }}
                    className="mt-1.5 w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB: SOCIAIS */}
        {activeTab === 'sociais' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  Habilidades Sociais
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  {c.creationMode
                    ? 'Distribua 7 pontos (Tier I a partir de 5 pts). Permite até −2 em uma habilidade.'
                    : 'Tiers: 0 (0–4), I (5–14), II (15–29), III (30–54), IV (55–79), V (80+). Mínimo −2.'}
                </p>
              </div>
              <div className="font-mono-num text-xs">
                <span className="text-[var(--text-secondary)]">Total: </span>
                <span className="font-semibold text-[var(--text-primary)]">{socSum}</span>
                {c.creationMode && (
                  <>
                    <span className="text-[var(--text-secondary)]"> / 7 · Restante: </span>
                    <span
                      className={`font-semibold ${
                        socRemaining === 0 ? 'text-[var(--ok)]' : 'text-[var(--danger)]'
                      }`}
                    >
                      {socRemaining}
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="divide-y divide-[var(--divider)]">
              {SOCIAL_SKILLS.map((skill: SocialSkillName) => {
                const pts = Number(c.social[skill] || 0);
                const tier = getSocialSkillTier(pts);
                const defaultTitle = getSocialSkillDefaultTitle(skill, tier);

                return (
                  <div
                    key={skill}
                    className="grid grid-cols-1 gap-3 py-3.5 sm:grid-cols-[160px_100px_72px_1fr] sm:items-center"
                  >
                    <div className="text-sm font-medium text-[var(--text-primary)]">
                      {skill}
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-[var(--text-secondary)] sm:hidden">
                        Pontos
                      </label>
                      <input
                        type="number"
                        min={-2}
                        value={c.social[skill]}
                        onChange={(e) => {
                          const raw = Number(e.target.value);
                          const clamped = Number.isNaN(raw) ? 0 : Math.max(-2, raw);
                          const nextTier = getSocialSkillTier(clamped);
                          const curTitle = c.socialTitles[skill] || '';
                          const nextTitle = isDefaultSocialTitle(skill, curTitle)
                            ? getSocialSkillDefaultTitle(skill, nextTier)
                            : curTitle;
                          commit({
                            ...c,
                            social: { ...c.social, [skill]: clamped },
                            socialTitles: { ...c.socialTitles, [skill]: nextTitle },
                          });
                        }}
                        className="font-mono-num w-full rounded-lg px-3 py-1.5 text-sm"
                      />
                    </div>
                    <div className="font-mono-num text-xs font-medium text-[var(--text-secondary)]">
                      Tier {SOCIAL_TIER_ROMAN[tier]}
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-[var(--text-secondary)] sm:hidden">
                        Título
                      </label>
                      <input
                        type="text"
                        value={c.socialTitles[skill]}
                        onChange={(e) =>
                          commit({
                            ...c,
                            socialTitles: { ...c.socialTitles, [skill]: e.target.value },
                          })
                        }
                        placeholder={defaultTitle}
                        className="w-full rounded-lg px-3 py-1.5 text-sm"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB: PERSONAS */}
        {activeTab === 'personas' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  Personas
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  {getPersonaSlotHint(c.class)}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  commit({ ...c, personas: [...c.personas, newPersona(c.level)] })
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Adicionar Persona
              </button>
            </div>

            {c.class === 'Sombras' && (() => {
              const shadow = c.shadowEssence || defaultShadowEssence();
              const basePm = calculateShadowEssenceBasePm(c.level);
              const totalPm = basePm + Number(shadow.pmBonus || 0);
              const spentPm = shadow.spells.reduce((a, s) => a + Number(s.tier || 0), 0);
              const remPm = totalPm - spentPm;
              return (
                <section className="rounded-xl bg-[var(--bg-subtle)] p-5 space-y-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                        Essência Cognitiva (Sombra)
                      </h3>
                      <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                        PM base = {basePm} (+1 em nível par, +2 em ímpar) · Máx. {MAX_PERSONA_SPELLS} magias
                      </p>
                    </div>
                    <div className="font-mono-num text-xs text-[var(--text-secondary)]">
                      PM Total: <strong className="text-[var(--text-primary)]">{totalPm}</strong> · Gasto:{' '}
                      <strong>{spentPm}</strong> · Restante:{' '}
                      <strong className={remPm < 0 ? 'text-[var(--danger)]' : 'text-[var(--text-primary)]'}>
                        {remPm}
                      </strong>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_140px]">
                    <div>
                      <label className="block text-[11px] text-[var(--text-secondary)]">
                        Habilidade Natural da Sombra
                      </label>
                      <input
                        type="text"
                        value={shadow.naturalAbility}
                        onChange={(e) =>
                          updateShadowEssence({ naturalAbility: e.target.value })
                        }
                        placeholder="Ex.: Forma Sombria, Adaptação..."
                        className="mt-1 w-full rounded-lg bg-[var(--bg-surface)] px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--text-secondary)]">
                        PM Bônus
                      </label>
                      <input
                        type="number"
                        step="0.25"
                        value={shadow.pmBonus}
                        onChange={(e) =>
                          updateShadowEssence({ pmBonus: Number(e.target.value) || 0 })
                        }
                        className="font-mono-num mt-1 w-full rounded-lg bg-[var(--bg-surface)] px-3 py-2 text-sm"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-xs font-medium text-[var(--text-secondary)]">
                      Magias da Essência ({shadow.spells.length}/{MAX_PERSONA_SPELLS})
                    </span>
                    {shadow.spells.length < MAX_PERSONA_SPELLS && (
                      <button
                        type="button"
                        onClick={() => onOpenAddSpell(-1)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:opacity-85 transition-opacity"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Adicionar Magia
                      </button>
                    )}
                  </div>

                  {shadow.spells.length > 0 && (
                    <div className="space-y-2">
                      {shadow.spells.map((s, si) => (
                        <div
                          key={si}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--bg-surface)] px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-medium text-[var(--text-primary)]">
                              {s.name || 'Sem nome'}
                            </span>
                            <span className="font-mono-num ml-2 text-[var(--text-secondary)]">
                              Tier {s.tier || 0} · {s.type || '—'}
                            </span>
                            {s.effect && (
                              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                                {s.effect}
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              updateShadowEssence({
                                spells: shadow.spells.filter((_, j) => j !== si),
                              })
                            }
                            className="rounded-md px-2 py-1 text-[var(--danger)] hover:bg-[var(--danger-bg)] transition-colors"
                          >
                            Remover
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              );
            })()}

            {c.personas.length === 0 ? (
              <div className="rounded-xl bg-[var(--bg-subtle)] p-8 text-center">
                <p className="text-sm text-[var(--text-secondary)]">
                  Nenhuma persona cadastrada ainda.
                </p>
              </div>
            ) : (
              <div className="space-y-8 divide-y divide-[var(--divider)]">
                {c.personas.map((p, idx) => {
                  const isEmergente = c.class === 'Emergentes';
                  const isOnipotente = p.types.includes('Onipotente');
                  const spent = p.spells.reduce((a, s) => {
                    const baseTier = Number(s.tier || 0);
                    if (isOnipotente && s.type === 'Onipotente' && baseTier > 0) {
                      return a + Math.max(0.5, baseTier - 1);
                    }
                    return a + baseTier;
                  }, 0);
                  const remaining = Number(p.pm || 0) - spent;
                  const nullifies = p.nullifies || [];
                  const reflects = p.reflects || [];
                  const drains = p.drains || [];

                  return (
                    <section key={p.id} className={idx > 0 ? 'pt-8' : ''}>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <h3 className="text-base font-semibold text-[var(--text-primary)]">
                          Persona {idx + 1}
                          {p.name ? ` · ${p.name}` : ''}
                        </h3>
                        <button
                          type="button"
                          onClick={() =>
                            onRequestConfirm(
                              'Remover persona',
                              `Deseja remover ${p.name || `Persona ${idx + 1}`}?`,
                              () =>
                                commit({
                                  ...c,
                                  personas: c.personas.filter((_, i) => i !== idx),
                                })
                            )
                          }
                          className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-bg)] transition-colors"
                        >
                          Remover
                        </button>
                      </div>

                      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
                        <div>
                          <label className="block text-xs font-medium text-[var(--text-secondary)]">
                            Nome
                          </label>
                          <input
                            type="text"
                            value={p.name}
                            onChange={(e) => updatePersona(idx, { name: e.target.value })}
                            placeholder="Nome da Persona"
                            className="mt-1.5 w-full rounded-lg px-3 py-2 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[var(--text-secondary)]">
                            Nível (Nv.)
                          </label>
                          <input
                            type="number"
                            min={1}
                            value={p.level}
                            onChange={(e) =>
                              updatePersona(idx, {
                                level: Math.max(1, Number(e.target.value) || 1),
                              })
                            }
                            className="font-mono-num mt-1.5 w-full rounded-lg px-3 py-2 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[var(--text-secondary)]">
                            PM Bônus
                          </label>
                          <input
                            type="number"
                            step="0.25"
                            value={p.pmBonus}
                            onChange={(e) =>
                              updatePersona(idx, { pmBonus: Number(e.target.value) || 0 })
                            }
                            className="font-mono-num mt-1.5 w-full rounded-lg px-3 py-2 text-sm"
                          />
                        </div>
                      </div>

                      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                          <label className="block text-xs font-medium text-[var(--text-secondary)]">
                            Convicção
                          </label>
                          <input
                            type="text"
                            value={p.conviction}
                            onChange={(e) =>
                              updatePersona(idx, { conviction: e.target.value })
                            }
                            className="mt-1.5 w-full rounded-lg px-3 py-2 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[var(--text-secondary)]">
                            Habilidade Natural
                          </label>
                          <input
                            type="text"
                            value={p.naturalAbility}
                            onChange={(e) =>
                              updatePersona(idx, { naturalAbility: e.target.value })
                            }
                            className="mt-1.5 w-full rounded-lg px-3 py-2 text-sm"
                          />
                        </div>
                      </div>

                      <div className="font-mono-num mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 rounded-lg bg-[var(--bg-subtle)] px-4 py-2.5 text-xs">
                        <div className="flex flex-wrap gap-x-6 gap-y-1">
                          <span>
                            PM Total: <strong>{p.pm}</strong>
                          </span>
                          <span>
                            Gasto: <strong>{spent}</strong>
                          </span>
                          <span>
                            Restante:{' '}
                            <strong className={remaining < 0 ? 'text-[var(--danger)]' : ''}>
                              {remaining}
                            </strong>
                          </span>
                        </div>
                        {isOnipotente && (
                          <span className="font-sans text-[11px] text-[var(--text-secondary)]">
                            Tipo Onipotente: −1 PM em magias Onipotentes (mín. 0,5)
                          </span>
                        )}
                      </div>

                      {/* Tipos */}
                      <div className="mt-5">
                        <div className="flex items-baseline justify-between gap-2">
                          <h4 className="text-xs font-medium text-[var(--text-secondary)]">
                            Tipos {isEmergente ? '(Emergente: variável)' : '(até 3)'}
                          </h4>
                          <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
                            {p.types.length} selecionado(s)
                          </span>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {PERSONA_TYPES.map((type) => {
                            const selected = p.types.includes(type);
                            return (
                              <button
                                key={type}
                                type="button"
                                onClick={() => {
                                  if (selected) {
                                    updatePersona(idx, {
                                      types: p.types.filter((t) => t !== type),
                                    });
                                  } else {
                                    if (!isEmergente && p.types.length >= 3) {
                                      onNotify(
                                        'Personas de classes não-Emergentes podem ter no máximo 3 tipos.'
                                      );
                                      return;
                                    }
                                    updatePersona(idx, { types: [...p.types, type] });
                                  }
                                }}
                                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                                  selected
                                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                                    : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle-hover)] hover:text-[var(--text-primary)]'
                                }`}
                              >
                                {type}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Afinidades: Resistências, Fraquezas, Anula, Reflete, Drena */}
                      <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2">
                        <div>
                          <h4 className="text-xs font-medium text-[var(--text-secondary)]">
                            Resistências ({p.resistances.length}
                            {c.creationMode ? ' · máx. 1 em criação' : ''})
                          </h4>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {RESISTANCE_TYPES.map((type) => {
                              const selected = p.resistances.includes(type);
                              return (
                                <button
                                  key={type}
                                  type="button"
                                  onClick={() => {
                                    if (selected) {
                                      updatePersona(idx, {
                                        resistances: p.resistances.filter((t) => t !== type),
                                      });
                                    } else {
                                      if (c.creationMode && p.resistances.length >= 1) {
                                        onNotify(
                                          'Durante a criação, cada persona pode ter no máximo 1 resistência.'
                                        );
                                        return;
                                      }
                                      updatePersona(idx, {
                                        resistances: [...p.resistances, type],
                                      });
                                    }
                                  }}
                                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                                    selected
                                      ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                                      : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle-hover)] hover:text-[var(--text-primary)]'
                                  }`}
                                >
                                  {type}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div>
                          <h4 className="text-xs font-medium text-[var(--text-secondary)]">
                            Fraquezas ({p.weaknesses.length}
                            {c.creationMode ? ' · máx. 1 em criação' : ''})
                          </h4>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {RESISTANCE_TYPES.map((type) => {
                              const selected = p.weaknesses.includes(type);
                              return (
                                <button
                                  key={type}
                                  type="button"
                                  onClick={() => {
                                    if (selected) {
                                      updatePersona(idx, {
                                        weaknesses: p.weaknesses.filter((t) => t !== type),
                                      });
                                    } else {
                                      if (c.creationMode && p.weaknesses.length >= 1) {
                                        onNotify(
                                          'Durante a criação, cada persona pode ter no máximo 1 fraqueza.'
                                        );
                                        return;
                                      }
                                      updatePersona(idx, {
                                        weaknesses: [...p.weaknesses, type],
                                      });
                                    }
                                  }}
                                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                                    selected
                                      ? 'bg-[var(--danger)] text-white'
                                      : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle-hover)] hover:text-[var(--text-primary)]'
                                  }`}
                                >
                                  {type}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>

                      {!c.creationMode && (
                        <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-3">
                          {(
                            [
                              ['Anula', 'nullifies', nullifies],
                              ['Reflete', 'reflects', reflects],
                              ['Drena', 'drains', drains],
                            ] as const
                          ).map(([label, field, list]) => (
                            <div key={field}>
                              <h4 className="text-xs font-medium text-[var(--text-secondary)]">
                                {label} ({list.length})
                              </h4>
                              <div className="mt-2 flex flex-wrap gap-1.5">
                                {RESISTANCE_TYPES.map((type) => {
                                  const selected = list.includes(type);
                                  return (
                                    <button
                                      key={type}
                                      type="button"
                                      onClick={() => {
                                        const nextList = selected
                                          ? list.filter((t) => t !== type)
                                          : [...list, type];
                                        updatePersona(idx, { [field]: nextList });
                                      }}
                                      className={`rounded-lg px-2 py-1 text-[11px] font-medium transition-colors ${
                                        selected
                                          ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                                          : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle-hover)] hover:text-[var(--text-primary)]'
                                      }`}
                                    >
                                      {type}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Magias */}
                      <div className="mt-6">
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="text-xs font-medium text-[var(--text-secondary)]">
                            Magias ({p.spells.length}/{MAX_PERSONA_SPELLS})
                          </h4>
                          {p.spells.length < MAX_PERSONA_SPELLS && (
                            <button
                              type="button"
                              onClick={() => onOpenAddSpell(idx)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              Adicionar Magia
                            </button>
                          )}
                        </div>

                        {p.spells.length === 0 ? (
                          <p className="mt-2 text-xs text-[var(--text-muted)]">
                            Nenhuma magia cadastrada nesta persona.
                          </p>
                        ) : (
                          <div className="mt-3 space-y-3">
                            {p.spells.map((s, si) => {
                              const updateSpell = (patch: Partial<typeof s>) => {
                                const spells = p.spells.map((item, j) =>
                                  j === si ? { ...item, ...patch } : item
                                );
                                updatePersona(idx, { spells });
                              };

                              return (
                                <div
                                  key={si}
                                  className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-3"
                                >
                                  <div className="flex items-center justify-between">
                                    <span className="font-mono-num text-xs font-semibold text-[var(--text-primary)]">
                                      Magia {si + 1}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updatePersona(idx, {
                                          spells: p.spells.filter((_, j) => j !== si),
                                        })
                                      }
                                      className="rounded-md px-2 py-1 text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-bg)] transition-colors"
                                    >
                                      Remover
                                    </button>
                                  </div>

                                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                                    <div>
                                      <label className="block text-[11px] text-[var(--text-secondary)]">
                                        Nome
                                      </label>
                                      <input
                                        type="text"
                                        value={s.name}
                                        onChange={(e) => updateSpell({ name: e.target.value })}
                                        className="mt-1 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[11px] text-[var(--text-secondary)]">
                                        Tipo
                                      </label>
                                      <input
                                        type="text"
                                        value={s.type}
                                        onChange={(e) => updateSpell({ type: e.target.value })}
                                        className="mt-1 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[11px] text-[var(--text-secondary)]">
                                        Categoria
                                      </label>
                                      <input
                                        type="text"
                                        value={s.category}
                                        onChange={(e) =>
                                          updateSpell({ category: e.target.value })
                                        }
                                        className="mt-1 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[11px] text-[var(--text-secondary)]">
                                        Tier
                                      </label>
                                      <input
                                        type="number"
                                        min={0}
                                        step="0.25"
                                        value={s.tier}
                                        onChange={(e) =>
                                          updateSpell({
                                            tier: Math.max(0, Number(e.target.value) || 0),
                                          })
                                        }
                                        className="font-mono-num mt-1 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[11px] text-[var(--text-secondary)]">
                                        Alcance
                                      </label>
                                      <input
                                        type="text"
                                        value={s.range}
                                        onChange={(e) => updateSpell({ range: e.target.value })}
                                        className="mt-1 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[11px] text-[var(--text-secondary)]">
                                        Alvo
                                      </label>
                                      <input
                                        type="text"
                                        value={s.target}
                                        onChange={(e) => updateSpell({ target: e.target.value })}
                                        className="mt-1 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[11px] text-[var(--text-secondary)]">
                                        Usos
                                      </label>
                                      <input
                                        type="text"
                                        value={s.uses}
                                        onChange={(e) => updateSpell({ uses: e.target.value })}
                                        className="mt-1 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[11px] text-[var(--text-secondary)]">
                                        Reprimir
                                      </label>
                                      <input
                                        type="text"
                                        value={s.repress}
                                        onChange={(e) =>
                                          updateSpell({ repress: e.target.value })
                                        }
                                        className="mt-1 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                                      />
                                    </div>
                                  </div>

                                  <div>
                                    <label className="block text-[11px] text-[var(--text-secondary)]">
                                      Efeito
                                    </label>
                                    <textarea
                                      rows={2}
                                      value={s.effect}
                                      onChange={(e) => updateSpell({ effect: e.target.value })}
                                      className="mt-1 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                                    />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </section>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB: EQUIPAMENTO */}
        {activeTab === 'equipamento' && (
          <div className="space-y-8">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Equipamento e Inventário
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Opcional. Criação livre, negociada com o Mestre.
              </p>
            </div>

            <section className="space-y-3">
              <h3 className="text-xs font-medium text-[var(--text-secondary)]">Arma</h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="block text-[11px] text-[var(--text-secondary)]">Nome</label>
                  <input
                    type="text"
                    value={c.equipment.weapon.name}
                    onChange={(e) =>
                      commit({
                        ...c,
                        equipment: {
                          ...c.equipment,
                          weapon: { ...c.equipment.weapon, name: e.target.value },
                        },
                      })
                    }
                    className="mt-1 w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--text-secondary)]">Dano</label>
                  <input
                    type="text"
                    value={c.equipment.weapon.damage}
                    onChange={(e) =>
                      commit({
                        ...c,
                        equipment: {
                          ...c.equipment,
                          weapon: { ...c.equipment.weapon, damage: e.target.value },
                        },
                      })
                    }
                    className="mt-1 w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--text-secondary)]">Alcance</label>
                  <input
                    type="text"
                    value={c.equipment.weapon.range}
                    onChange={(e) =>
                      commit({
                        ...c,
                        equipment: {
                          ...c.equipment,
                          weapon: { ...c.equipment.weapon, range: e.target.value },
                        },
                      })
                    }
                    className="mt-1 w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--text-secondary)]">Efeito</label>
                  <input
                    type="text"
                    value={c.equipment.weapon.effect}
                    onChange={(e) =>
                      commit({
                        ...c,
                        equipment: {
                          ...c.equipment,
                          weapon: { ...c.equipment.weapon, effect: e.target.value },
                        },
                      })
                    }
                    className="mt-1 w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>
              </div>
            </section>

            <section className="space-y-3">
              <h3 className="text-xs font-medium text-[var(--text-secondary)]">
                Ataque Secundário
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="block text-[11px] text-[var(--text-secondary)]">Nome</label>
                  <input
                    type="text"
                    value={c.equipment.secondaryAttack.name}
                    onChange={(e) =>
                      commit({
                        ...c,
                        equipment: {
                          ...c.equipment,
                          secondaryAttack: {
                            ...c.equipment.secondaryAttack,
                            name: e.target.value,
                          },
                        },
                      })
                    }
                    className="mt-1 w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--text-secondary)]">Dano</label>
                  <input
                    type="text"
                    value={c.equipment.secondaryAttack.damage}
                    onChange={(e) =>
                      commit({
                        ...c,
                        equipment: {
                          ...c.equipment,
                          secondaryAttack: {
                            ...c.equipment.secondaryAttack,
                            damage: e.target.value,
                          },
                        },
                      })
                    }
                    className="mt-1 w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--text-secondary)]">Alcance</label>
                  <input
                    type="text"
                    value={c.equipment.secondaryAttack.range}
                    onChange={(e) =>
                      commit({
                        ...c,
                        equipment: {
                          ...c.equipment,
                          secondaryAttack: {
                            ...c.equipment.secondaryAttack,
                            range: e.target.value,
                          },
                        },
                      })
                    }
                    className="mt-1 w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--text-secondary)]">Efeito</label>
                  <input
                    type="text"
                    value={c.equipment.secondaryAttack.effect}
                    onChange={(e) =>
                      commit({
                        ...c,
                        equipment: {
                          ...c.equipment,
                          secondaryAttack: {
                            ...c.equipment.secondaryAttack,
                            effect: e.target.value,
                          },
                        },
                      })
                    }
                    className="mt-1 w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>
              </div>
            </section>

            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
              <section className="space-y-3">
                <h3 className="text-xs font-medium text-[var(--text-secondary)]">Armadura</h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_90px]">
                  <div>
                    <label className="block text-[11px] text-[var(--text-secondary)]">Nome</label>
                    <input
                      type="text"
                      value={c.equipment.armor.name}
                      onChange={(e) =>
                        commit({
                          ...c,
                          equipment: {
                            ...c.equipment,
                            armor: { ...c.equipment.armor, name: e.target.value },
                          },
                        })
                      }
                      className="mt-1 w-full rounded-lg px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--text-secondary)]">RD</label>
                    <input
                      type="number"
                      min={0}
                      value={c.equipment.armor.rd}
                      onChange={(e) =>
                        commit({
                          ...c,
                          equipment: {
                            ...c.equipment,
                            armor: {
                              ...c.equipment.armor,
                              rd: Math.max(0, Number(e.target.value) || 0),
                            },
                          },
                        })
                      }
                      className="font-mono-num mt-1 w-full rounded-lg px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--text-secondary)]">Efeito</label>
                  <input
                    type="text"
                    value={c.equipment.armor.effect}
                    onChange={(e) =>
                      commit({
                        ...c,
                        equipment: {
                          ...c.equipment,
                          armor: { ...c.equipment.armor, effect: e.target.value },
                        },
                      })
                    }
                    className="mt-1 w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>
              </section>

              <section className="space-y-3">
                <h3 className="text-xs font-medium text-[var(--text-secondary)]">Acessório</h3>
                <div>
                  <label className="block text-[11px] text-[var(--text-secondary)]">Nome</label>
                  <input
                    type="text"
                    value={c.equipment.accessory.name}
                    onChange={(e) =>
                      commit({
                        ...c,
                        equipment: {
                          ...c.equipment,
                          accessory: { ...c.equipment.accessory, name: e.target.value },
                        },
                      })
                    }
                    className="mt-1 w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--text-secondary)]">Efeito</label>
                  <input
                    type="text"
                    value={c.equipment.accessory.effect}
                    onChange={(e) =>
                      commit({
                        ...c,
                        equipment: {
                          ...c.equipment,
                          accessory: { ...c.equipment.accessory, effect: e.target.value },
                        },
                      })
                    }
                    className="mt-1 w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>
              </section>
            </div>

            <hr className="border-[var(--divider)]" />

            <section>
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                Equipamento Misto / Anotações diversas
              </label>
              <textarea
                rows={2}
                value={c.equipment.mixedEquip}
                onChange={(e) =>
                  commit({
                    ...c,
                    equipment: { ...c.equipment, mixedEquip: e.target.value },
                  })
                }
                className="mt-1.5 w-full rounded-lg px-3 py-2 text-sm"
              />
            </section>

            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-medium text-[var(--text-secondary)]">Itens</h3>
                <button
                  type="button"
                  onClick={() =>
                    commit({
                      ...c,
                      equipment: {
                        ...c.equipment,
                        items: [...c.equipment.items, { name: '', qty: 1 }],
                      },
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Adicionar Item
                </button>
              </div>
              {c.equipment.items.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">Nenhum item no inventário.</p>
              ) : (
                <div className="space-y-2">
                  {c.equipment.items.map((it, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={it.name}
                        placeholder="Nome ou descrição"
                        onChange={(e) => {
                          const items = c.equipment.items.map((x, j) =>
                            j === i ? { ...x, name: e.target.value } : x
                          );
                          commit({ ...c, equipment: { ...c.equipment, items } });
                        }}
                        className="min-w-0 flex-1 rounded-lg px-3 py-2 text-sm"
                      />
                      <input
                        type="number"
                        min={0}
                        value={it.qty}
                        onChange={(e) => {
                          const items = c.equipment.items.map((x, j) =>
                            j === i
                              ? { ...x, qty: Math.max(0, Number(e.target.value) || 0) }
                              : x
                          );
                          commit({ ...c, equipment: { ...c.equipment, items } });
                        }}
                        className="font-mono-num w-16 shrink-0 rounded-lg px-2.5 py-2 text-sm sm:w-20 sm:px-3"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          commit({
                            ...c,
                            equipment: {
                              ...c.equipment,
                              items: c.equipment.items.filter((_, j) => j !== i),
                            },
                          })
                        }
                        className="rounded-lg p-2 text-[var(--danger)] hover:bg-[var(--danger-bg)] transition-colors"
                        aria-label="Remover item"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section>
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                Feitos (níveis 2, 4, 6, 8, 10, 12, 14, 16, 18, 20 e extras)
              </label>
              <textarea
                rows={4}
                value={c.equipment.feats}
                onChange={(e) =>
                  commit({
                    ...c,
                    equipment: { ...c.equipment, feats: e.target.value },
                  })
                }
                className="mt-1.5 w-full rounded-lg px-3 py-2 text-sm"
              />
            </section>
          </div>
        )}

        {/* TAB: CONFIDENTES */}
        {activeTab === 'confidentes' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  Confidentes (Links Sociais)
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Registre vínculos construídos ao longo da campanha.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  commit({
                    ...c,
                    confidants: [...c.confidants, { arcana: '', name: '', rank: 1 }],
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                Adicionar Confidente
              </button>
            </div>

            {c.confidants.length === 0 ? (
              <div className="rounded-xl bg-[var(--bg-subtle)] p-8 text-center">
                <p className="text-sm text-[var(--text-secondary)]">
                  Nenhum confidente registrado ainda.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {c.confidants.map((cf, i) => (
                  <div
                    key={i}
                    className="grid grid-cols-1 gap-3 rounded-xl bg-[var(--bg-subtle)] p-4 sm:grid-cols-[180px_1fr_110px_auto] sm:items-end"
                  >
                    <div>
                      <label className="block text-[11px] text-[var(--text-secondary)]">
                        Arcana
                      </label>
                      <TonalSelect
                        value={cf.arcana}
                        onChange={(val) => {
                          const confidants = c.confidants.map((item, j) =>
                            j === i ? { ...item, arcana: val } : item
                          );
                          commit({ ...c, confidants });
                        }}
                        surface="surface"
                        size="md"
                        className="mt-1 w-full"
                        options={ARCANA_OPTIONS.map((a) => ({ value: a, label: a || '—' }))}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--text-secondary)]">
                        Nome do Confidente
                      </label>
                      <input
                        type="text"
                        value={cf.name}
                        onChange={(e) => {
                          const confidants = c.confidants.map((item, j) =>
                            j === i ? { ...item, name: e.target.value } : item
                          );
                          commit({ ...c, confidants });
                        }}
                        className="mt-1 w-full rounded-lg bg-[var(--bg-surface)] px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--text-secondary)]">
                        Rank (1–100)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={cf.rank}
                        onChange={(e) => {
                          const val = Math.max(
                            1,
                            Math.min(100, Number(e.target.value) || 1)
                          );
                          const confidants = c.confidants.map((item, j) =>
                            j === i ? { ...item, rank: val } : item
                          );
                          commit({ ...c, confidants });
                        }}
                        className="font-mono-num mt-1 w-full rounded-lg bg-[var(--bg-surface)] px-3 py-2 text-sm"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        commit({
                          ...c,
                          confidants: c.confidants.filter((_, j) => j !== i),
                        })
                      }
                      className="rounded-lg p-2 text-[var(--danger)] hover:bg-[var(--danger-bg)] transition-colors justify-self-end"
                      aria-label="Remover confidente"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB: EXTRAS */}
        {activeTab === 'extras' && (
          <div className="space-y-8">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Informações Extras
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Detalhes opcionais de história, aparência, preferências e anotações.
              </p>
            </div>

            <ExtrasSection
              title="Dados Pessoais e Origem"
              fields={[
                ['Pronomes', 'pronouns', 'Ele/Dele, Ela/Dela, Elu/Delu'],
                ['Idade', 'age', ''],
                ['Apelido(s)', 'nicknames', ''],
                ['Aniversário', 'birthday', ''],
                ['Signo', 'zodiac', ''],
                ['Cidade Natal', 'hometown', ''],
                ['País / Guardiões', 'country', ''],
                ['Educação Formal', 'education', ''],
                ['Trabalho', 'job', ''],
                ['Idiomas', 'languages', ''],
              ]}
              extra={c.extra}
              onUpdate={(k, v) => commit({ ...c, extra: { ...c.extra, [k]: v } })}
            />

            <hr className="border-[var(--divider)]" />

            <ExtrasSection
              title="Personalidade e Vínculos"
              fields={[
                ['Experiências Passadas', 'pastExp', ''],
                ['Hobbies', 'hobbies', ''],
                ['Medos', 'fears', ''],
                ['Ambição', 'ambition', ''],
                ['Sonho', 'dream', ''],
                ['Filosofia', 'philosophy', ''],
                ['Aliados', 'allies', ''],
                ['Rivais', 'rivals', ''],
                ['Fama', 'fame', ''],
              ]}
              extra={c.extra}
              onUpdate={(k, v) => commit({ ...c, extra: { ...c.extra, [k]: v } })}
            />

            <hr className="border-[var(--divider)]" />

            <ExtrasSection
              title="Aparência"
              fields={[
                ['Altura', 'height', ''],
                ['Peso', 'weight', ''],
                ['Cabelo', 'hair', ''],
                ['Olhos', 'eyes', ''],
                ['Piercing / Tatuagens', 'piercings', ''],
                ['Cicatrizes', 'scars', ''],
                ['Roupas', 'clothes', ''],
                ['Corpo', 'body', ''],
              ]}
              extra={c.extra}
              onUpdate={(k, v) => commit({ ...c, extra: { ...c.extra, [k]: v } })}
            />

            <hr className="border-[var(--divider)]" />

            <div className="space-y-4">
              <h3 className="text-xs font-medium text-[var(--text-secondary)]">
                Preferências e Situação
              </h3>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {(
                  [
                    ['Comida', 'food'],
                    ['Música', 'music'],
                    ['Televisão', 'tv'],
                    ['Literatura', 'literature'],
                    ['Situação Financeira', 'financial'],
                    ['Moradia', 'housing'],
                  ] as const
                ).map(([label, key]) => (
                  <div key={key}>
                    <label className="block text-xs font-medium text-[var(--text-secondary)]">
                      {label}
                    </label>
                    <input
                      type="text"
                      value={c.extra[key]}
                      onChange={(e) =>
                        commit({ ...c, extra: { ...c.extra, [key]: e.target.value } })
                      }
                      className="mt-1.5 w-full rounded-lg px-3 py-2 text-sm"
                    />
                  </div>
                ))}
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    Ocupação e Habilidade
                  </label>
                  <TonalSelect
                    value={c.extra.jobSkill}
                    onChange={(val) =>
                      commit({ ...c, extra: { ...c.extra, jobSkill: val } })
                    }
                    size="md"
                    className="mt-1.5 w-full"
                    options={[
                      { value: '', label: '—' },
                      ...SOCIAL_SKILLS.map((sk) => ({ value: sk, label: sk })),
                    ]}
                  />
                </div>
              </div>
            </div>

            <hr className="border-[var(--divider)]" />

            <div className="space-y-4">
              <h3 className="text-xs font-medium text-[var(--text-secondary)]">
                Anotações e Recursos
              </h3>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {(
                  [
                    ['Eventos Notáveis', 'events'],
                    ['Relacionamentos', 'relationships'],
                    ['Retrato e Persona', 'portrait'],
                    ['Notas', 'notes'],
                  ] as const
                ).map(([label, key]) => (
                  <div key={key}>
                    <label className="block text-xs font-medium text-[var(--text-secondary)]">
                      {label}
                    </label>
                    <textarea
                      rows={3}
                      value={c.extra[key]}
                      onChange={(e) =>
                        commit({ ...c, extra: { ...c.extra, [key]: e.target.value } })
                      }
                      className="mt-1.5 w-full rounded-lg px-3 py-2 text-sm"
                    />
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    PR (Pontos de Recurso)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.25"
                    value={c.extra.pr || 0}
                    onChange={(e) =>
                      commit({
                        ...c,
                        extra: {
                          ...c.extra,
                          pr: Math.max(0, Number(e.target.value) || 0),
                        },
                      })
                    }
                    className="font-mono-num mt-1.5 w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    Blocos Trab.
                  </label>
                  <input
                    type="text"
                    value={c.extra.workBlocks}
                    placeholder="Ex.: DOM, SEG, TER"
                    onChange={(e) =>
                      commit({ ...c, extra: { ...c.extra, workBlocks: e.target.value } })
                    }
                    className="mt-1.5 w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    Bloqueios / Status
                  </label>
                  <input
                    type="text"
                    value={c.extra.statusBlocks}
                    placeholder="Ex.: Atordoado, Envenenado"
                    onChange={(e) =>
                      commit({
                        ...c,
                        extra: { ...c.extra, statusBlocks: e.target.value },
                      })
                    }
                    className="mt-1.5 w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

interface ExtrasSectionProps {
  title: string;
  fields: ReadonlyArray<readonly [string, keyof Character['extra'], string]>;
  extra: Character['extra'];
  onUpdate: (key: keyof Character['extra'], value: string) => void;
}

const ExtrasSection: React.FC<ExtrasSectionProps> = ({
  title,
  fields,
  extra,
  onUpdate,
}) => (
  <section className="space-y-4">
    <h3 className="text-xs font-medium text-[var(--text-secondary)]">{title}</h3>
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {fields.map(([label, key, placeholder]) => (
        <div key={key}>
          <label className="block text-xs font-medium text-[var(--text-secondary)]">
            {label}
          </label>
          <input
            type="text"
            value={String(extra[key] ?? '')}
            placeholder={placeholder}
            onChange={(e) => onUpdate(key, e.target.value)}
            className="mt-1.5 w-full rounded-lg px-3 py-2 text-sm"
          />
        </div>
      ))}
    </div>
  </section>
);
