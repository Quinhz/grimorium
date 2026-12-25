import React, { useEffect } from 'react';
import { Printer, X } from 'lucide-react';
import {
  ATTR_INFO,
  CORE_GRIMORIO_PLUGIN_ID,
  SOCIAL_SKILLS,
  SOCIAL_TIER_ROMAN,
  calculateShadowEssenceBasePm,
  getSocialSkillDefaultTitle,
  getSocialSkillTier,
} from '../data/constants';
import { buildInitialCustomData, ensureV2Schema } from '../data/plugins';
import { buildSystemContext, evaluateCondition } from '../utils/systemEngine';
import type { Character, PluginDefinition } from '../types';

interface PrintPreviewModalProps {
  open: boolean;
  character: Character | null;
  plugin?: PluginDefinition | null;
  onClose: () => void;
}

const EXTRA_PRINT_FIELDS: ReadonlyArray<readonly [string, keyof Character['extra']]> = [
  ['Pronomes', 'pronouns'],
  ['Idade', 'age'],
  ['Apelido(s)', 'nicknames'],
  ['Aniversário', 'birthday'],
  ['Signo', 'zodiac'],
  ['Cidade Natal', 'hometown'],
  ['País/Guardiões', 'country'],
  ['Eventos Notáveis', 'events'],
  ['Educação Formal', 'education'],
  ['Trabalho', 'job'],
  ['Experiências Passadas', 'pastExp'],
  ['Hobbies', 'hobbies'],
  ['Medos', 'fears'],
  ['Ambição', 'ambition'],
  ['Sonho', 'dream'],
  ['Filosofia', 'philosophy'],
  ['Relacionamentos', 'relationships'],
  ['Idiomas', 'languages'],
  ['Aliados', 'allies'],
  ['Rivais', 'rivals'],
  ['Fama', 'fame'],
  ['Altura', 'height'],
  ['Peso', 'weight'],
  ['Cabelo', 'hair'],
  ['Olhos', 'eyes'],
  ['Piercing/Tatuagens', 'piercings'],
  ['Cicatrizes', 'scars'],
  ['Roupas', 'clothes'],
  ['Corpo', 'body'],
  ['Comida', 'food'],
  ['Música', 'music'],
  ['Televisão', 'tv'],
  ['Literatura', 'literature'],
  ['Situação Financeira', 'financial'],
  ['Moradia', 'housing'],
  ['Ocupação e Habilidade', 'jobSkill'],
  ['Notas', 'notes'],
  ['PR', 'pr'],
  ['Blocos Trab.', 'workBlocks'],
  ['Bloqueios/Status', 'statusBlocks'],
];

export const PrintPreviewModal: React.FC<PrintPreviewModalProps> = ({
  open,
  character,
  plugin,
  onClose,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || !character) return null;

  const c = character;
  const isCustomSystem = Boolean(
    c.systemId && c.systemId !== CORE_GRIMORIO_PLUGIN_ID && plugin?.systemSchema
  );

  if (isCustomSystem && plugin?.systemSchema) {
    const schema = ensureV2Schema(plugin.systemSchema);
    const cd = c.customData || buildInitialCustomData(schema, c.level);
    const ctx = buildSystemContext(schema, cd, c);
    const visibleTabs = (schema.tabs || []).filter((t) =>
      evaluateCondition(t.visibleIf, ctx, true)
    );

    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        role="dialog"
        aria-modal="true"
        aria-label="Exportar ficha como PDF"
      >
        <div className="flex w-full max-w-4xl flex-col overflow-hidden rounded-xl bg-[var(--bg-surface)] shadow-2xl max-h-[92dvh]">
          <div className="no-print flex items-center justify-between border-b border-[var(--divider)] px-6 py-4">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Pré-visualização para PDF
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Clique em Salvar PDF e escolha &ldquo;Salvar como PDF&rdquo; na janela de impressão.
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

          <div className="print-area flex-1 overflow-y-auto bg-white p-8 text-zinc-900 space-y-5">
            <div className="flex items-start gap-5 border-b border-zinc-200 pb-5">
              {c.portraitImage && (
                <img
                  src={c.portraitImage}
                  alt={c.name || 'Retrato'}
                  className="h-24 w-24 shrink-0 rounded-lg object-cover"
                />
              )}
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                  {plugin.name}
                </div>
                <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-zinc-900">
                  {c.name || 'Sem nome'}
                </h1>
                <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-600">
                  <span>
                    <strong className="text-zinc-900">{schema.metaLabel}:</strong>{' '}
                    {cd.archetype || c.class || '—'}
                  </span>
                  <span className="font-mono-num">
                    <strong className="text-zinc-900">{schema.levelLabel}:</strong> {c.level}
                  </span>
                  <span>
                    <strong className="text-zinc-900">Jogador:</strong> {c.player || '—'}
                  </span>
                </div>
              </div>
            </div>

            {visibleTabs.map((tab) => (
              <div key={tab.id} className="space-y-4">
                {tab.sections
                  .filter((sec) => evaluateCondition(sec.visibleIf, ctx, true))
                  .map((sec) => {
                    const blocks = sec.blocks.filter((blk) =>
                      evaluateCondition(blk.visibleIf, ctx, true)
                    );
                    if (blocks.length === 0) return null;

                    const attrs = blocks.filter((b) => b.kind === 'attribute');
                    const derived = blocks.filter((b) => b.kind === 'derived');
                    const resources = blocks.filter((b) => b.kind === 'resource');
                    const skills = blocks.filter((b) => b.kind === 'skill');
                    const trackers = blocks.filter((b) => b.kind === 'tracker');
                    const fields = blocks.filter((b) => b.kind === 'field');
                    const lists = blocks.filter((b) => b.kind === 'list');
                    const notes = blocks.filter((b) => b.kind === 'note');

                    return (
                      <div key={sec.id} className="print-section space-y-2.5 border-b border-zinc-100 pb-4 last:border-b-0">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                          {sec.title}
                        </h3>

                        {attrs.length > 0 && (
                          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                            {attrs.map((attr) => (
                              <div
                                key={attr.id}
                                className="rounded-lg bg-zinc-100 px-2 py-2 text-center"
                              >
                                <div className="text-[11px] font-semibold text-zinc-500">
                                  {attr.key}
                                </div>
                                <div className="font-mono-num mt-0.5 text-lg font-bold text-zinc-900">
                                  {cd.attributes[attr.key] ?? attr.defaultValue ?? 0}
                                </div>
                                <div className="text-[10px] text-zinc-500">{attr.label}</div>
                              </div>
                            ))}
                          </div>
                        )}

                        {derived.length > 0 && (
                          <div className="flex flex-wrap gap-3">
                            {derived.map((d) => {
                              const val = ctx.derived[d.key]?.value ?? 0;
                              return (
                                <div
                                  key={d.id}
                                  className="rounded-lg bg-zinc-50 px-3 py-1.5 text-xs"
                                >
                                  <span className="text-zinc-500">{d.label}: </span>
                                  <strong className="font-mono-num text-zinc-900">
                                    {String(val)}
                                    {d.suffix && d.suffix !== '+' ? ` ${d.suffix}` : ''}
                                  </strong>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {resources.length > 0 && (
                          <div className="font-mono-num flex flex-wrap gap-x-6 gap-y-1 rounded-lg bg-zinc-50 px-4 py-2 text-xs text-zinc-700">
                            {resources.map((res) => {
                              const state = cd.resources[res.key] || {
                                current: res.defaultMax ?? 10,
                                maxBonus: 0,
                              };
                              const totalMax =
                                (ctx.resourceMaxes[res.key] ?? Number(res.defaultMax || 10)) +
                                Number(state.maxBonus || 0);
                              return (
                                <span key={res.id}>
                                  <strong>{res.label}:</strong> {state.current}/{totalMax}
                                </span>
                              );
                            })}
                          </div>
                        )}

                        {trackers.length > 0 && (
                          <div className="font-mono-num flex flex-wrap gap-x-6 gap-y-1 text-xs text-zinc-700">
                            {trackers.map((tb) => {
                              const max = ctx.trackerMaxes[tb.key] ?? tb.max ?? 6;
                              const cur = ctx.vars.get(tb.key.toLowerCase()) ?? 0;
                              return (
                                <span key={tb.id}>
                                  <strong>{tb.label}:</strong> {String(cur)}/{max}
                                </span>
                              );
                            })}
                          </div>
                        )}

                        {skills.length > 0 && (
                          <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs">
                            {skills.map((sk) => (
                              <div
                                key={sk.id}
                                className="flex items-center justify-between border-b border-zinc-200 py-1"
                              >
                                <span>
                                  {sk.label}
                                  {sk.attributeKey ? ` (${sk.attributeKey})` : ''}
                                </span>
                                <span className="font-mono-num font-semibold">
                                  {ctx.skillTotals[sk.key] ??
                                    cd.skills[sk.label] ??
                                    sk.defaultValue ??
                                    0}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}

                        {fields.length > 0 && (
                          <div className="space-y-1 text-xs text-zinc-800">
                            {fields.map((f) => {
                              const val =
                                f.fieldType === 'checkbox'
                                  ? cd.toggles?.[f.key]
                                    ? 'Sim'
                                    : 'Não'
                                  : cd.fields[f.key] || f.defaultText || '';
                              if (!val) return null;
                              return (
                                <p key={f.id}>
                                  <strong>{f.label}:</strong> {val}
                                </p>
                              );
                            })}
                          </div>
                        )}

                        {lists.map((listDef) => {
                          const items = cd.lists[listDef.key] || [];
                          if (items.length === 0) return null;
                          return (
                            <div key={listDef.id} className="space-y-1 text-xs text-zinc-800">
                              <div className="font-semibold text-zinc-600">{listDef.label}</div>
                              {items.map((item) => {
                                const colSummary = (listDef.columns || [])
                                  .map((col) => {
                                    const v = item.fields?.[col.key];
                                    return v !== undefined && v !== '' && v !== false
                                      ? `${col.label}: ${v === true ? 'Sim' : v}`
                                      : null;
                                  })
                                  .filter(Boolean)
                                  .join(' · ');
                                return (
                                  <div key={item.id} className="border-b border-zinc-100 pb-1">
                                    <strong>{item.title || 'Sem título'}</strong>
                                    {item.value ? ` · ${item.value}` : ''}
                                    {colSummary ? ` · ${colSummary}` : ''}
                                    {item.notes ? (
                                      <p className="text-zinc-600">{item.notes}</p>
                                    ) : null}
                                  </div>
                                );
                              })}
                            </div>
                          );
                        })}

                        {notes.map((nb) => {
                          const text =
                            nb.staticContent ||
                            (nb.key === 'notas' || nb.key === 'notes'
                              ? cd.notes
                              : cd.fields[nb.key] || '');
                          if (!text) return null;
                          return (
                            <div key={nb.id}>
                              <div className="text-xs font-semibold text-zinc-600">
                                {nb.label}
                              </div>
                              <p className="mt-1 whitespace-pre-wrap text-xs text-zinc-800">
                                {text}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
              </div>
            ))}
          </div>

          <div className="no-print flex items-center justify-end gap-2 border-t border-[var(--divider)] px-6 py-3.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-[var(--bg-subtle)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
            >
              <Printer className="h-4 w-4" />
              Salvar PDF
            </button>
          </div>
        </div>
      </div>
    );
  }

  const e = c.equipment;
  const hasAspects = Boolean(c.conviction || c.aspects.some(Boolean));
  const hasEquip = Boolean(
    e.weapon.name ||
      e.secondaryAttack.name ||
      e.armor.name ||
      e.accessory.name ||
      e.mixedEquip ||
      e.items.length > 0 ||
      e.feats
  );
  const filledExtras = EXTRA_PRINT_FIELDS.filter(
    ([, k]) => c.extra[k] !== '' && c.extra[k] !== 0 && c.extra[k] != null
  );
  const enCur = Number(c.energia.current ?? 0);
  const fatigue = enCur < 0 ? Math.floor(Math.abs(enCur) / 2) : 0;
  const effAgi = Number(c.attributes.AGI || 0) - fatigue;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Exportar ficha como PDF"
    >
      <div className="flex w-full max-w-4xl flex-col overflow-hidden rounded-xl bg-[var(--bg-surface)] shadow-2xl max-h-[92dvh]">
        <div className="no-print flex items-center justify-between border-b border-[var(--divider)] px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Pré-visualização para PDF
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Clique em Salvar PDF e escolha &ldquo;Salvar como PDF&rdquo; na janela de impressão.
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

        <div className="print-area flex-1 overflow-y-auto bg-white p-8 text-zinc-900">
          {/* Cabeçalho */}
          <div className="flex items-start gap-5 border-b border-zinc-200 pb-5">
            {c.portraitImage && (
              <img
                src={c.portraitImage}
                alt={c.name || 'Retrato'}
                className="h-24 w-24 shrink-0 rounded-lg object-cover"
              />
            )}
            <div className="min-w-0 flex-1">
              <h1 className="text-2xl font-bold tracking-tight text-zinc-900">
                {c.name || 'Sem nome'}
              </h1>
              <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-600">
                <span>
                  <strong className="text-zinc-900">Classe:</strong> {c.class || '—'}
                </span>
                <span className="font-mono-num">
                  <strong className="text-zinc-900">Nível:</strong> {c.level}
                </span>
                <span className="font-mono-num">
                  <strong className="text-zinc-900">XP:</strong> {c.xp ?? 0}
                </span>
                <span>
                  <strong className="text-zinc-900">Arcana:</strong> {c.arcana || '—'}
                </span>
                <span>
                  <strong className="text-zinc-900">Jogador:</strong> {c.player || '—'}
                </span>
              </div>
            </div>
          </div>

          {/* Atributos e Derivados */}
          <div className="print-section mt-5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Atributos e Status
            </h3>
            <div className="mt-2 grid grid-cols-6 gap-2">
              {ATTR_INFO.map(([k, label]) => (
                <div
                  key={k}
                  className="rounded-lg bg-zinc-100 px-2 py-2.5 text-center"
                >
                  <div className="text-[11px] font-semibold text-zinc-500">{k}</div>
                  <div className="font-mono-num mt-0.5 text-lg font-bold text-zinc-900">
                    {c.attributes[k]}
                  </div>
                  <div className="text-[10px] text-zinc-500">{label}</div>
                </div>
              ))}
            </div>
            <div className="font-mono-num mt-3 flex flex-wrap gap-x-6 gap-y-1 rounded-lg bg-zinc-50 px-4 py-2.5 text-xs text-zinc-700">
              <span>
                <strong>PV:</strong> {c.pv.current}/{c.pv.max}
              </span>
              <span>
                <strong>Energia:</strong> {c.energia.current}/{c.energia.max}
              </span>
              <span>
                <strong>Iniciativa:</strong> {effAgi + Number(c.iniciativaBonus || 0)}
              </span>
              <span>
                <strong>Movimento:</strong> {Math.max(0, effAgi + 3)} esp.
              </span>
              <span>
                <strong>RD:</strong> {c.rd || 0}
              </span>
              <span>
                <strong>Pts. Aspec.:</strong> {c.ptsAspec || 0}
              </span>
              <span>
                <strong>Sorte:</strong> {c.luckCharges ?? c.attributes.SOR}
              </span>
              <span>
                <strong>Portas da Morte:</strong> {c.deathDoors ?? 3}/3
              </span>
            </div>
          </div>

          {/* Aspectos */}
          {hasAspects && (
            <div className="print-section mt-5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                Aspectos e Convicção
              </h3>
              <div className="mt-2 space-y-1 text-xs text-zinc-800">
                {c.conviction && (
                  <p>
                    <strong>Convicção:</strong> {c.conviction}
                  </p>
                )}
                {c.aspects.map((a, idx) =>
                  a ? (
                    <p key={idx}>
                      <strong>Aspecto {idx + 1}:</strong> {a}
                    </p>
                  ) : null
                )}
              </div>
            </div>
          )}

          {/* Sociais */}
          <div className="print-section mt-5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Habilidades Sociais
            </h3>
            <table className="mt-2 w-full border-collapse text-xs">
              <tbody>
                {SOCIAL_SKILLS.map((k) => {
                  const pts = c.social[k];
                  const tier = getSocialSkillTier(pts);
                  const title = c.socialTitles[k] || getSocialSkillDefaultTitle(k, tier);
                  return (
                    <tr key={k} className="border-b border-zinc-200">
                      <td className="py-1.5 font-medium text-zinc-900">{k}</td>
                      <td className="font-mono-num py-1.5 text-right">{pts} pts</td>
                      <td className="font-mono-num py-1.5 text-right">
                        Tier {SOCIAL_TIER_ROMAN[tier]}
                      </td>
                      <td className="py-1.5 pl-4 text-zinc-600">{title}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Essência Cognitiva (Sombras) */}
          {c.class === 'Sombras' && c.shadowEssence && (
            <div className="print-section mt-5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                Essência Cognitiva (Sombra)
              </h3>
              <div className="mt-2 rounded-lg bg-zinc-50 p-3.5 text-xs">
                <div className="font-mono-num text-zinc-600">
                  <strong>PM Total:</strong>{' '}
                  {calculateShadowEssenceBasePm(c.level) + Number(c.shadowEssence.pmBonus || 0)}
                </div>
                {c.shadowEssence.naturalAbility && (
                  <p className="mt-1 text-zinc-700">
                    <strong>Habilidade Natural:</strong> {c.shadowEssence.naturalAbility}
                  </p>
                )}
                {c.shadowEssence.spells.length > 0 && (
                  <p className="mt-1 text-zinc-700">
                    <strong>Magias:</strong>{' '}
                    {c.shadowEssence.spells.map((s) => s.name || '—').join(', ')}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Personas */}
          {c.personas.length > 0 && (
            <div className="print-section mt-5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                Personas
              </h3>
              <div className="mt-2 space-y-4">
                {c.personas.map((p) => (
                  <div
                    key={p.id}
                    className="print-section rounded-lg bg-zinc-50 p-3.5 text-xs"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <strong className="text-sm text-zinc-900">
                        {p.name || 'Persona sem nome'}
                      </strong>
                      <span className="font-mono-num text-zinc-600">
                        Nv. {p.level} · PM {p.pm}
                      </span>
                    </div>
                    {(p.conviction || p.naturalAbility) && (
                      <div className="mt-1 space-y-0.5 text-zinc-700">
                        {p.conviction && (
                          <p>
                            <strong>Convicção:</strong> {p.conviction}
                          </p>
                        )}
                        {p.naturalAbility && (
                          <p>
                            <strong>Habilidade Natural:</strong> {p.naturalAbility}
                          </p>
                        )}
                      </div>
                    )}
                    <div className="mt-1 flex flex-wrap gap-x-4 text-zinc-600">
                      {p.types.length > 0 && (
                        <span>
                          <strong>Tipos:</strong> {p.types.join(', ')}
                        </span>
                      )}
                      {p.resistances.length > 0 && (
                        <span>
                          <strong>Resiste:</strong> {p.resistances.join(', ')}
                        </span>
                      )}
                      {p.weaknesses.length > 0 && (
                        <span>
                          <strong>Fraco:</strong> {p.weaknesses.join(', ')}
                        </span>
                      )}
                      {p.nullifies && p.nullifies.length > 0 && (
                        <span>
                          <strong>Anula:</strong> {p.nullifies.join(', ')}
                        </span>
                      )}
                      {p.reflects && p.reflects.length > 0 && (
                        <span>
                          <strong>Reflete:</strong> {p.reflects.join(', ')}
                        </span>
                      )}
                      {p.drains && p.drains.length > 0 && (
                        <span>
                          <strong>Drena:</strong> {p.drains.join(', ')}
                        </span>
                      )}
                    </div>
                    {p.spells.length > 0 && (
                      <table className="mt-2.5 w-full border-collapse text-[11px]">
                        <thead>
                          <tr className="border-b border-zinc-300 text-left text-zinc-500">
                            <th className="py-1 pr-2">Magia</th>
                            <th className="py-1 pr-2">Tipo</th>
                            <th className="py-1 pr-2">Tier</th>
                            <th className="py-1 pr-2">Alcance</th>
                            <th className="py-1">Efeito</th>
                          </tr>
                        </thead>
                        <tbody>
                          {p.spells.map((s, si) => (
                            <tr key={si} className="border-b border-zinc-200">
                              <td className="py-1 pr-2 font-medium text-zinc-900">
                                {s.name || '—'}
                              </td>
                              <td className="py-1 pr-2">{s.type || '—'}</td>
                              <td className="font-mono-num py-1 pr-2">{s.tier || 0}</td>
                              <td className="py-1 pr-2">{s.range || '—'}</td>
                              <td className="py-1 text-zinc-700">{s.effect || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Equipamento */}
          {hasEquip && (
            <div className="print-section mt-5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                Equipamento e Inventário
              </h3>
              <div className="mt-2 space-y-1 text-xs text-zinc-800">
                {e.weapon.name && (
                  <p>
                    <strong>Arma:</strong> {e.weapon.name} (Dano: {e.weapon.damage || '—'},
                    Alcance: {e.weapon.range || '—'}){e.weapon.effect ? ` — ${e.weapon.effect}` : ''}
                  </p>
                )}
                {e.secondaryAttack.name && (
                  <p>
                    <strong>Ataque Secundário:</strong> {e.secondaryAttack.name} (Dano:{' '}
                    {e.secondaryAttack.damage || '—'}, Alcance: {e.secondaryAttack.range || '—'})
                    {e.secondaryAttack.effect ? ` — ${e.secondaryAttack.effect}` : ''}
                  </p>
                )}
                {e.armor.name && (
                  <p>
                    <strong>Armadura:</strong> {e.armor.name} (RD: {e.armor.rd || 0})
                    {e.armor.effect ? ` — ${e.armor.effect}` : ''}
                  </p>
                )}
                {e.accessory.name && (
                  <p>
                    <strong>Acessório:</strong> {e.accessory.name}
                    {e.accessory.effect ? ` — ${e.accessory.effect}` : ''}
                  </p>
                )}
                {e.mixedEquip && (
                  <p>
                    <strong>Equip. Misto:</strong> {e.mixedEquip}
                  </p>
                )}
                {e.items.length > 0 && (
                  <p>
                    <strong>Itens:</strong>{' '}
                    {e.items
                      .map((it) => `${it.name || '?'}${it.qty > 1 ? ` (×${it.qty})` : ''}`)
                      .join(', ')}
                  </p>
                )}
                {e.feats && (
                  <p>
                    <strong>Feitos:</strong> {e.feats}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Confidentes */}
          {c.confidants.length > 0 && (
            <div className="print-section mt-5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                Confidentes
              </h3>
              <div className="mt-2 grid grid-cols-2 gap-1.5 text-xs">
                {c.confidants.map((cf, i) => (
                  <div key={i}>
                    <strong>{cf.arcana || '—'}</strong> · {cf.name || '—'} (Rank {cf.rank})
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Extras */}
          {filledExtras.length > 0 && (
            <div className="print-section mt-5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                Informações Extras
              </h3>
              <div className="mt-2 columns-2 gap-6 text-xs text-zinc-800">
                {filledExtras.map(([label, k]) => (
                  <p key={k} className="mb-1 break-inside-avoid">
                    <strong>{label}:</strong> {String(c.extra[k])}
                  </p>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="no-print flex items-center justify-end gap-2 border-t border-[var(--divider)] px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[var(--bg-subtle)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
          >
            <Printer className="h-4 w-4" />
            Salvar PDF
          </button>
        </div>
      </div>
    </div>
  );
};
