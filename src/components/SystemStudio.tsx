import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Check,
  Code2,
  Dices,
  Eye,
  EyeOff,
  HelpCircle,
  Layers,
  LayoutGrid,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { buildInitialCustomData, ensureV2Schema } from '../data/plugins';
import { SYSTEM_TEMPLATES } from '../data/systemTemplates';
import {
  collectAllBlocks,
  extractLegacySectionCompat,
  normalizeTabsStructure,
  sanitizeJsonValue,
  validateFormulaSyntax,
  validateSystemSchema,
} from '../utils/systemEngine';
import { DynamicSystemSheetBody } from './GenericSheet';
import { Switch } from './Switch';
import { TonalSelect } from './TonalSelect';
import type {
  Character,
  CustomSystemSchema,
  PluginDefinition,
  SystemBlockDef,
  SystemBlockKind,
  SystemFieldInputType,
  SystemListColumnDef,
  SystemSectionDef,
  SystemTabDef,
  SystemTrackerStyle,
} from '../types';

interface SystemStudioProps {
  draft: PluginDefinition;
  onCancel: () => void;
  onSave: (plugin: PluginDefinition) => void;
}

function makeId(prefix = 'id'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

const BLOCK_KIND_OPTIONS: Array<{ value: SystemBlockKind; label: string; hint: string }> = [
  { value: 'attribute', label: 'Atributo', hint: 'Número editável principal (ex: FOR, DES)' },
  { value: 'derived', label: 'Derivado (Fórmula)', hint: 'Valor calculado automático (ex: Modificador, CA)' },
  { value: 'resource', label: 'Recurso / Barra', hint: 'Atual / Máximo com barra e bônus (ex: PV, Mana)' },
  { value: 'skill', label: 'Perícia', hint: 'Soma atributo vinculado + graduação + rolagem' },
  { value: 'tracker', label: 'Marcador / Relógio', hint: 'Bolinhas, relógio radial (4–12) ou caixas' },
  { value: 'field', label: 'Campo de Dados', hint: 'Texto, número, seletor, checkbox ou tags' },
  { value: 'list', label: 'Lista / Tabela', hint: 'Itens repetíveis com colunas e soma automática' },
  { value: 'note', label: 'Bloco de Notas', hint: 'Texto longo editável ou caixa de regras fixa' },
];

const FIELD_TYPE_OPTIONS: Array<{ value: SystemFieldInputType; label: string }> = [
  { value: 'text', label: 'Texto curto' },
  { value: 'textarea', label: 'Texto longo' },
  { value: 'number', label: 'Número' },
  { value: 'select', label: 'Lista de opções (Select)' },
  { value: 'checkbox', label: 'Interruptor Sim/Não (Condição)' },
  { value: 'tags', label: 'Tags / Chips' },
];

const TRACKER_STYLE_OPTIONS: Array<{ value: SystemTrackerStyle; label: string }> = [
  { value: 'pips', label: 'Bolinhas (Pips)' },
  { value: 'clock', label: 'Relógio Radial (Clock)' },
  { value: 'checks', label: 'Caixas de Marcação' },
];

function createDefaultBlock(kind: SystemBlockKind, index: number): SystemBlockDef {
  const n = index + 1;
  switch (kind) {
    case 'attribute':
      return {
        id: makeId('blk'),
        kind: 'attribute',
        key: `ATR${n}`,
        label: `Atributo ${n}`,
        defaultValue: 10,
        rollFormula: '1d20',
      };
    case 'derived':
      return {
        id: makeId('blk'),
        kind: 'derived',
        key: `DERIV_${n}`,
        label: `Derivado ${n}`,
        formula: '10 + NIVEL',
      };
    case 'resource':
      return {
        id: makeId('blk'),
        kind: 'resource',
        key: `res_${n}`,
        label: `Recurso ${n}`,
        defaultMax: 10,
        formula: '10 + NIVEL * 2',
        allowNegative: false,
      };
    case 'skill':
      return {
        id: makeId('blk'),
        kind: 'skill',
        key: `PERICIA_${n}`,
        label: `Perícia ${n}`,
        defaultValue: 0,
        attributeKey: '',
        rollFormula: `1d20 + @PERICIA_${n}`,
      };
    case 'tracker':
      return {
        id: makeId('blk'),
        kind: 'tracker',
        key: `MARCADOR_${n}`,
        label: `Marcador ${n}`,
        trackerStyle: 'clock',
        max: 4,
        defaultValue: 0,
      };
    case 'field':
      return {
        id: makeId('blk'),
        kind: 'field',
        key: `CAMPO_${n}`,
        label: `Campo ${n}`,
        fieldType: 'text',
        placeholder: '',
      };
    case 'list':
      return {
        id: makeId('blk'),
        kind: 'list',
        key: `lista_${n}`,
        label: `Lista ${n}`,
        itemLabel: 'Item',
        hasNotes: true,
        columns: [{ id: makeId('col'), key: 'valor', label: 'Valor', type: 'text' }],
      };
    case 'note':
      return {
        id: makeId('blk'),
        kind: 'note',
        key: `nota_${n}`,
        label: `Anotações ${n}`,
        rows: 5,
      };
  }
}

function createSandboxCharacter(plugin: PluginDefinition, schema: CustomSystemSchema): Character {
  return {
    id: 'preview-sandbox',
    systemId: plugin.id,
    creationMode: false,
    name: 'Personagem Teste',
    class: 'Aventureiro',
    level: 1,
    xp: 0,
    arcana: '',
    player: 'Prévia',
    attributes: { FOR: 1, MAG: 1, TEC: 1, AGI: 1, VIT: 1, SOR: 1 },
    pv: { current: 10, max: 10, maxBonus: 0 },
    energia: { current: 5, max: 5, maxBonus: 0 },
    iniciativaBonus: 0,
    rd: 0,
    ptsAspec: 0,
    conviction: '',
    aspects: ['', '', '', ''],
    social: {
      Conhecimento: 0,
      Disciplina: 0,
      Empatia: 0,
      Charme: 0,
      Expressão: 0,
      Coragem: 0,
    },
    socialTitles: {
      Conhecimento: '',
      Disciplina: '',
      Empatia: '',
      Charme: '',
      Expressão: '',
      Coragem: '',
    },
    personas: [],
    equipment: {
      weapon: { name: '', damage: '', range: '', effect: '' },
      secondaryAttack: { name: '', damage: '', range: '', effect: '' },
      armor: { name: '', rd: 0, effect: '' },
      accessory: { name: '', effect: '' },
      mixedEquip: '',
      items: [],
      feats: '',
    },
    confidants: [],
    extra: {
      pronouns: '',
      age: '',
      nicknames: '',
      birthday: '',
      zodiac: '',
      hometown: '',
      country: '',
      events: '',
      education: '',
      job: '',
      pastExp: '',
      hobbies: '',
      fears: '',
      ambition: '',
      dream: '',
      philosophy: '',
      relationships: '',
      languages: '',
      allies: '',
      rivals: '',
      fame: '',
      height: '',
      weight: '',
      hair: '',
      eyes: '',
      piercings: '',
      scars: '',
      clothes: '',
      body: '',
      food: '',
      music: '',
      tv: '',
      literature: '',
      financial: '',
      housing: '',
      jobSkill: '',
      portrait: '',
      notes: '',
      pr: 0,
      workBlocks: '',
      statusBlocks: '',
    },
    portraitImage: '',
    customData: buildInitialCustomData(schema, 1),
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

export const SystemStudio: React.FC<SystemStudioProps> = ({
  draft: initialDraft,
  onCancel,
  onSave,
}) => {
  const [draft, setDraft] = useState<PluginDefinition>(() => ({
    ...initialDraft,
    systemSchema: ensureV2Schema(initialDraft.systemSchema),
  }));

  const schema = useMemo(
    () => ensureV2Schema(draft.systemSchema),
    [draft.systemSchema]
  );
  const tabs = schema.tabs || [];

  // Navigation & Editor UI state
  const [editorMode, setEditorMode] = useState<'visual' | 'json'>('visual');
  const [mobilePane, setMobilePane] = useState<'structure' | 'editor' | 'preview'>('editor');
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [showHiddenPreview, setShowHiddenPreview] = useState(true);

  const [selectedTarget, setSelectedTarget] = useState<'meta' | 'section'>(
    tabs.length > 0 ? 'section' : 'meta'
  );
  const [selectedTabId, setSelectedTabId] = useState<string>(tabs[0]?.id || '');
  const [selectedSectionId, setSelectedSectionId] = useState<string>(
    tabs[0]?.sections[0]?.id || ''
  );
  const [expandedBlockId, setExpandedBlockId] = useState<string>(
    tabs[0]?.sections[0]?.blocks[0]?.id || ''
  );

  // JSON editor buffer
  const [jsonText, setJsonText] = useState<string>(() =>
    JSON.stringify(
      {
        name: initialDraft.name,
        version: initialDraft.version,
        author: initialDraft.author,
        description: initialDraft.description,
        systemSchema: ensureV2Schema(initialDraft.systemSchema),
      },
      null,
      2
    )
  );
  const [jsonError, setJsonError] = useState<string | null>(null);

  // Live Preview Sandbox character
  const [previewChar, setPreviewChar] = useState<Character>(() =>
    createSandboxCharacter(draft, schema)
  );

  // Keep selectedTabId / selectedSectionId valid
  useEffect(() => {
    if (tabs.length === 0) return;
    const t = tabs.find((x) => x.id === selectedTabId) || tabs[0];
    if (t.id !== selectedTabId) setSelectedTabId(t.id);
    if (t.sections.length > 0 && !t.sections.some((s) => s.id === selectedSectionId)) {
      setSelectedSectionId(t.sections[0].id);
    }
  }, [tabs, selectedTabId, selectedSectionId]);

  const activeTab = tabs.find((t) => t.id === selectedTabId) || tabs[0] || null;
  const activeSection =
    activeTab?.sections.find((s) => s.id === selectedSectionId) ||
    activeTab?.sections[0] ||
    null;

  // All available variable keys for autocompletion hints
  const availableKeys = useMemo(() => {
    const blocks = collectAllBlocks(schema);
    const list: string[] = ['NIVEL'];
    for (const b of blocks) {
      if (b.key && !list.includes(b.key)) list.push(b.key);
    }
    return list;
  }, [schema]);

  const validationIssues = useMemo(() => validateSystemSchema(schema), [schema]);
  const errorIssues = validationIssues.filter((i) => i.level === 'error');

  const commitSchema = (nextSchemaPartial: Partial<CustomSystemSchema>) => {
    const merged: CustomSystemSchema = {
      ...schema,
      ...nextSchemaPartial,
      schemaVersion: 2,
    };
    const nextTabs = normalizeTabsStructure(merged.tabs || []);
    const compat = extractLegacySectionCompat(nextTabs);
    const finalSchema: CustomSystemSchema = {
      ...merged,
      tabs: nextTabs,
      attributes: compat.attributes,
      resources: compat.resources,
      skills: compat.skills,
      fields: compat.fields,
      lists: compat.lists,
    };
    setDraft((prev) => ({
      ...prev,
      systemSchema: finalSchema,
      updatedAt: Date.now(),
    }));
  };

  const updateTab = (tabId: string, updater: (t: SystemTabDef) => SystemTabDef) => {
    commitSchema({
      tabs: tabs.map((t) => (t.id === tabId ? updater(t) : t)),
    });
  };

  const updateSection = (
    tabId: string,
    secId: string,
    updater: (s: SystemSectionDef) => SystemSectionDef
  ) => {
    updateTab(tabId, (t) => ({
      ...t,
      sections: t.sections.map((s) => (s.id === secId ? updater(s) : s)),
    }));
  };

  const moveItem = <T,>(arr: T[], idx: number, dir: -1 | 1): T[] => {
    const target = idx + dir;
    if (target < 0 || target >= arr.length) return arr;
    const copy = [...arr];
    const [picked] = copy.splice(idx, 1);
    copy.splice(target, 0, picked);
    return copy;
  };

  const syncJsonFromDraft = () => {
    setJsonText(
      JSON.stringify(
        {
          name: draft.name,
          version: draft.version,
          author: draft.author,
          description: draft.description,
          systemSchema: schema,
        },
        null,
        2
      )
    );
    setJsonError(null);
  };

  const handleSwitchMode = (mode: 'visual' | 'json') => {
    if (mode === 'json') {
      syncJsonFromDraft();
      setEditorMode('json');
    } else {
      setEditorMode('visual');
    }
  };

  const applyJsonChanges = (): boolean => {
    try {
      const parsed = JSON.parse(jsonText);
      const safe = sanitizeJsonValue(parsed) as Record<string, unknown> | undefined;
      if (!safe || typeof safe !== 'object' || Array.isArray(safe)) {
        setJsonError('O JSON raiz deve ser um objeto { ... }.');
        return false;
      }
      const nextSchema = ensureV2Schema(
        (safe.systemSchema as Partial<CustomSystemSchema>) || (safe as Partial<CustomSystemSchema>)
      );
      const nextDraft: PluginDefinition = {
        ...draft,
        name: typeof safe.name === 'string' && safe.name.trim() ? safe.name : draft.name,
        version: typeof safe.version === 'string' ? safe.version : draft.version,
        author: typeof safe.author === 'string' ? safe.author : draft.author,
        description:
          typeof safe.description === 'string' ? safe.description : draft.description,
        systemSchema: nextSchema,
        updatedAt: Date.now(),
      };
      setDraft(nextDraft);
      setPreviewChar(createSandboxCharacter(nextDraft, nextSchema));
      setJsonError(null);
      return true;
    } catch (err) {
      setJsonError(err instanceof Error ? err.message : 'JSON inválido.');
      return false;
    }
  };

  const handleApplyTemplate = (presetId: string) => {
    const preset = SYSTEM_TEMPLATES.find((t) => t.id === presetId);
    if (!preset) return;
    const clonedSchema = ensureV2Schema(JSON.parse(JSON.stringify(preset.schema)));
    const nextDraft: PluginDefinition = {
      ...draft,
      name: preset.id === 'minimalista-livre' ? draft.name : preset.name,
      description: preset.description,
      systemSchema: clonedSchema,
      updatedAt: Date.now(),
    };
    setDraft(nextDraft);
    setPreviewChar(createSandboxCharacter(nextDraft, clonedSchema));
    if (clonedSchema.tabs && clonedSchema.tabs.length > 0) {
      setSelectedTabId(clonedSchema.tabs[0].id);
      setSelectedSectionId(clonedSchema.tabs[0].sections[0]?.id || '');
      setSelectedTarget('section');
    }
    setShowTemplateModal(false);
    if (editorMode === 'json') {
      setJsonText(
        JSON.stringify(
          {
            name: nextDraft.name,
            version: nextDraft.version,
            author: nextDraft.author,
            description: nextDraft.description,
            systemSchema: clonedSchema,
          },
          null,
          2
        )
      );
      setJsonError(null);
    }
  };

  const handleSave = () => {
    let finalDraft = draft;
    if (editorMode === 'json') {
      try {
        const parsed = JSON.parse(jsonText);
        const safe = sanitizeJsonValue(parsed) as Record<string, unknown> | undefined;
        if (!safe || typeof safe !== 'object' || Array.isArray(safe)) {
          setJsonError('O JSON raiz deve ser um objeto { ... }.');
          return;
        }
        const nextSchema = ensureV2Schema(
          (safe.systemSchema as Partial<CustomSystemSchema>) ||
            (safe as Partial<CustomSystemSchema>)
        );
        finalDraft = {
          ...draft,
          name: typeof safe.name === 'string' && safe.name.trim() ? safe.name : draft.name,
          version: typeof safe.version === 'string' ? safe.version : draft.version,
          author: typeof safe.author === 'string' ? safe.author : draft.author,
          description:
            typeof safe.description === 'string' ? safe.description : draft.description,
          systemSchema: nextSchema,
        };
      } catch (err) {
        setJsonError(err instanceof Error ? err.message : 'Corrija o JSON antes de salvar.');
        return;
      }
    }
    onSave({
      ...finalDraft,
      name: finalDraft.name.trim() || 'Sistema sem nome',
      systemSchema: ensureV2Schema(finalDraft.systemSchema),
      updatedAt: Date.now(),
    });
  };

  /* ---------- Formula Syntax Helper Chips ---------- */
  const FormulaSyntaxBar: React.FC<{
    onInsert: (snippet: string) => void;
    allowDice?: boolean;
  }> = ({ onInsert, allowDice = false }) => (
    <div className="mt-1.5 flex flex-wrap gap-1">
      {availableKeys.slice(0, 8).map((k) => (
        <button
          key={k}
          type="button"
          onClick={() => onInsert(`@${k}`)}
          className="font-mono-num rounded bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle-hover)] hover:text-[var(--text-primary)]"
          title={`Inserir variável @${k}`}
        >
          @{k}
        </button>
      ))}
      <button
        type="button"
        onClick={() => onInsert('floor(( - 10) / 2)')}
        className="font-mono-num rounded bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
      >
        floor()
      </button>
      <button
        type="button"
        onClick={() => onInsert('if(condicao, 1, 0)')}
        className="font-mono-num rounded bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
      >
        if()
      </button>
      <button
        type="button"
        onClick={() => onInsert('sum(lista.col)')}
        className="font-mono-num rounded bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
      >
        sum()
      </button>
      {allowDice && (
        <>
          <button
            type="button"
            onClick={() => onInsert('1d20 + ')}
            className="font-mono-num rounded bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            1d20+
          </button>
          <button
            type="button"
            onClick={() => onInsert('2d20kh1 + ')}
            className="font-mono-num rounded bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            title="Vantagem: rola 2d20 e mantém o maior"
          >
            2d20kh1
          </button>
        </>
      )}
    </div>
  );

  /* ---------- Render Sub-Panes ---------- */

  const renderStructurePane = () => (
    <div className="space-y-3">
      <button
        type="button"
        onClick={() => {
          setSelectedTarget('meta');
          setMobilePane('editor');
        }}
        className={`w-full flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-left text-xs font-medium transition-colors ${
          selectedTarget === 'meta'
            ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
            : 'bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
        }`}
      >
        <span className="flex items-center gap-2 truncate">
          <LayoutGrid className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">Geral & Atalhos de Dados</span>
        </span>
      </button>

      <div className="rounded-2xl bg-[var(--bg-surface)] p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[var(--text-primary)]">
            Abas da Ficha ({tabs.length})
          </span>
          <button
            type="button"
            onClick={() => {
              const newSec: SystemSectionDef = {
                id: makeId('sec'),
                title: 'Nova Seção',
                columns: 2,
                blocks: [],
              };
              const newTab: SystemTabDef = {
                id: makeId('tab'),
                label: `Aba ${tabs.length + 1}`,
                columns: 1,
                sections: [newSec],
              };
              commitSchema({ tabs: [...tabs, newTab] });
              setSelectedTabId(newTab.id);
              setSelectedSectionId(newSec.id);
              setSelectedTarget('section');
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-[var(--bg-subtle)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]"
          >
            <Plus className="h-3 w-3" />
            Aba
          </button>
        </div>

        <div className="space-y-1.5">
          {tabs.map((tab, tIdx) => {
            const isTabActive = selectedTarget === 'section' && tab.id === activeTab?.id;
            return (
              <div
                key={tab.id}
                className={`rounded-xl p-2 transition-colors ${
                  isTabActive ? 'bg-[var(--bg-subtle)]' : 'hover:bg-[var(--bg-subtle)]/50'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTarget('section');
                      setSelectedTabId(tab.id);
                      if (tab.sections[0]) setSelectedSectionId(tab.sections[0].id);
                      setMobilePane('editor');
                    }}
                    className="min-w-0 flex-1 text-left text-xs font-semibold text-[var(--text-primary)] truncate py-0.5"
                  >
                    {tab.label || `Aba ${tIdx + 1}`}
                  </button>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={tIdx === 0}
                      onClick={() => commitSchema({ tabs: moveItem(tabs, tIdx, -1) })}
                      className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-30"
                      aria-label="Subir aba"
                    >
                      <ArrowUp className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={tIdx === tabs.length - 1}
                      onClick={() => commitSchema({ tabs: moveItem(tabs, tIdx, 1) })}
                      className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-30"
                      aria-label="Descer aba"
                    >
                      <ArrowDown className="h-3 w-3" />
                    </button>
                    {tabs.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          const next = tabs.filter((x) => x.id !== tab.id);
                          commitSchema({ tabs: next });
                          if (selectedTabId === tab.id && next[0]) {
                            setSelectedTabId(next[0].id);
                            setSelectedSectionId(next[0].sections[0]?.id || '');
                          }
                        }}
                        className="rounded p-1 text-[var(--danger)] hover:bg-[var(--danger-bg)]"
                        aria-label="Remover aba"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Sections inside tab */}
                <div className="mt-1.5 space-y-1 pl-2 border-l border-[var(--divider)]">
                  {tab.sections.map((sec, sIdx) => {
                    const isSecActive = isTabActive && sec.id === activeSection?.id;
                    return (
                      <div
                        key={sec.id}
                        className={`flex items-center justify-between gap-1 rounded-lg px-2 py-1 text-[11px] ${
                          isSecActive
                            ? 'bg-[var(--bg-surface)] font-medium text-[var(--text-primary)] shadow-sm'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedTarget('section');
                            setSelectedTabId(tab.id);
                            setSelectedSectionId(sec.id);
                            setMobilePane('editor');
                          }}
                          className="min-w-0 flex-1 text-left truncate"
                        >
                          {sec.title || `Seção ${sIdx + 1}`} ({sec.blocks.length})
                        </button>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            disabled={sIdx === 0}
                            onClick={() =>
                              updateTab(tab.id, (t) => ({
                                ...t,
                                sections: moveItem(t.sections, sIdx, -1),
                              }))
                            }
                            className="p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-30"
                            aria-label="Subir seção"
                          >
                            <ArrowUp className="h-2.5 w-2.5" />
                          </button>
                          <button
                            type="button"
                            disabled={sIdx === tab.sections.length - 1}
                            onClick={() =>
                              updateTab(tab.id, (t) => ({
                                ...t,
                                sections: moveItem(t.sections, sIdx, 1),
                              }))
                            }
                            className="p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-30"
                            aria-label="Descer seção"
                          >
                            <ArrowDown className="h-2.5 w-2.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateTab(tab.id, (t) => ({
                                ...t,
                                sections: t.sections.filter((x) => x.id !== sec.id),
                              }))
                            }
                            className="p-0.5 text-[var(--danger)] hover:bg-[var(--danger-bg)] rounded"
                            aria-label="Remover seção"
                          >
                            <Trash2 className="h-2.5 w-2.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => {
                      const newSec: SystemSectionDef = {
                        id: makeId('sec'),
                        title: `Seção ${tab.sections.length + 1}`,
                        columns: 2,
                        blocks: [],
                      };
                      updateTab(tab.id, (t) => ({
                        ...t,
                        sections: [...t.sections, newSec],
                      }));
                      setSelectedTarget('section');
                      setSelectedTabId(tab.id);
                      setSelectedSectionId(newSec.id);
                      setMobilePane('editor');
                    }}
                    className="flex w-full items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
                  >
                    <Plus className="h-3 w-3" />
                    Nova Seção
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Validation summary */}
      {validationIssues.length > 0 && (
        <div className="rounded-2xl bg-[var(--bg-surface)] p-3 space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
            <AlertTriangle className="h-3.5 w-3.5 text-amber-500 shrink-0" />
            <span>
              Diagnóstico ({errorIssues.length} erro{errorIssues.length === 1 ? '' : 's'})
            </span>
          </div>
          <div className="max-h-36 overflow-y-auto space-y-1">
            {validationIssues.map((iss, idx) => (
              <div
                key={idx}
                className={`rounded-lg px-2 py-1.5 text-[11px] leading-snug ${
                  iss.level === 'error'
                    ? 'bg-[var(--danger-bg)] text-[var(--danger)]'
                    : 'bg-[var(--warn-bg)] text-[var(--text-secondary)]'
                }`}
              >
                <strong>{iss.location}:</strong> {iss.message}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  const renderMetaEditor = () => (
    <div className="space-y-5">
      <section className="rounded-2xl bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Identificação & Rótulos do Sistema
          </h2>
          <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
            Defina nome, versão e como a ficha chama classe/arquétipo e nível.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              Nome do Sistema
            </label>
            <input
              type="text"
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              className="mt-1 w-full rounded-lg px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              Versão
            </label>
            <input
              type="text"
              value={draft.version}
              onChange={(e) => setDraft({ ...draft, version: e.target.value })}
              className="font-mono-num mt-1 w-full rounded-lg px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              Autor
            </label>
            <input
              type="text"
              value={draft.author}
              onChange={(e) => setDraft({ ...draft, author: e.target.value })}
              className="mt-1 w-full rounded-lg px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              Rótulo de Classe / Arquétipo
            </label>
            <input
              type="text"
              value={schema.metaLabel}
              onChange={(e) => commitSchema({ metaLabel: e.target.value })}
              placeholder="Ex.: Ocupação, Clã, Arquétipo"
              className="mt-1 w-full rounded-lg px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              Rótulo de Nível
            </label>
            <input
              type="text"
              value={schema.levelLabel}
              onChange={(e) => commitSchema({ levelLabel: e.target.value })}
              placeholder="Ex.: Nível, Tier, NEX"
              className="mt-1 w-full rounded-lg px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              Descrição
            </label>
            <textarea
              rows={2}
              value={draft.description}
              onChange={(e) => setDraft({ ...draft, description: e.target.value })}
              className="mt-1 w-full rounded-lg px-3 py-2 text-sm"
            />
          </div>
        </div>
      </section>

      <section className="rounded-2xl bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Atalhos de Rolagem (Dados & Ficha)
            </h2>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Aceita expressões livres como <code className="font-mono-num">1d20 + @FOR_MOD</code>,{' '}
              <code className="font-mono-num">2d20kh1</code> (vantagem) ou{' '}
              <code className="font-mono-num">1d6 + 6</code>.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              commitSchema({
                diceShortcuts: [
                  ...schema.diceShortcuts,
                  {
                    id: makeId('ds'),
                    label: 'Nova Rolagem',
                    qty: 1,
                    sides: 20,
                    modFormula: '0',
                    expression: '1d20',
                  },
                ],
              })
            }
            className="inline-flex items-center gap-1 rounded-lg bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]"
          >
            <Plus className="h-3.5 w-3.5" />
            Atalho
          </button>
        </div>

        <div className="space-y-2">
          {schema.diceShortcuts.map((sc, idx) => {
            const expr =
              sc.expression !== undefined
                ? sc.expression
                : `${sc.qty}d${sc.sides}${
                    sc.modFormula && sc.modFormula !== '0' ? ` + (${sc.modFormula})` : ''
                  }`;
            const exprErr = validateFormulaSyntax(expr);
            return (
              <div
                key={sc.id}
                className="rounded-xl bg-[var(--bg-subtle)] p-3 space-y-2"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={sc.label}
                    placeholder="Nome do atalho"
                    onChange={(e) =>
                      commitSchema({
                        diceShortcuts: schema.diceShortcuts.map((it, i) =>
                          i === idx ? { ...it, label: e.target.value } : it
                        ),
                      })
                    }
                    className="min-w-[140px] flex-1 rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium"
                  />
                  <input
                    type="text"
                    value={expr}
                    placeholder="Ex: 1d20 + @FOR_MOD"
                    onChange={(e) =>
                      commitSchema({
                        diceShortcuts: schema.diceShortcuts.map((it, i) =>
                          i === idx ? { ...it, expression: e.target.value } : it
                        ),
                      })
                    }
                    className="font-mono-num min-w-[160px] flex-1 rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      commitSchema({
                        diceShortcuts: schema.diceShortcuts.filter((_, i) => i !== idx),
                      })
                    }
                    className="shrink-0 rounded-lg p-1.5 text-[var(--danger)] hover:bg-[var(--danger-bg)]"
                    aria-label="Remover atalho"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                {exprErr && <p className="text-[11px] text-[var(--danger)]">{exprErr}</p>}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );

  const renderBlockInspector = (blk: SystemBlockDef, bIdx: number, sec: SystemSectionDef, tabId: string) => {
    const isExpanded = expandedBlockId === blk.id;
    const updateBlock = (patch: Partial<SystemBlockDef>) => {
      updateSection(tabId, sec.id, (s) => ({
        ...s,
        blocks: s.blocks.map((x) => (x.id === blk.id ? { ...x, ...patch } : x)),
      }));
    };

    const formulaErr = validateFormulaSyntax(blk.formula);
    const rollErr = validateFormulaSyntax(blk.rollFormula);
    const visErr = validateFormulaSyntax(blk.visibleIf);
    const hasErr = Boolean(formulaErr || rollErr || visErr);

    const kindLabel =
      BLOCK_KIND_OPTIONS.find((k) => k.value === blk.kind)?.label || blk.kind;

    return (
      <div
        key={blk.id}
        className={`rounded-xl bg-[var(--bg-subtle)] transition-colors ${
          hasErr ? 'ring-1 ring-[var(--danger)]' : ''
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
          <button
            type="button"
            onClick={() => setExpandedBlockId(isExpanded ? '' : blk.id)}
            className="flex min-w-0 flex-1 items-center gap-2 text-left"
          >
            <span className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)] shrink-0">
              {kindLabel}
            </span>
            <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
              {blk.label || blk.key}
            </span>
            <span className="font-mono-num hidden sm:inline text-[11px] text-[var(--text-muted)]">
              @{blk.key}
            </span>
          </button>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              disabled={bIdx === 0}
              onClick={() =>
                updateSection(tabId, sec.id, (s) => ({
                  ...s,
                  blocks: moveItem(s.blocks, bIdx, -1),
                }))
              }
              className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-30"
              aria-label="Subir bloco"
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={bIdx === sec.blocks.length - 1}
              onClick={() =>
                updateSection(tabId, sec.id, (s) => ({
                  ...s,
                  blocks: moveItem(s.blocks, bIdx, 1),
                }))
              }
              className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-30"
              aria-label="Descer bloco"
            >
              <ArrowDown className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                updateSection(tabId, sec.id, (s) => ({
                  ...s,
                  blocks: s.blocks.filter((x) => x.id !== blk.id),
                }))
              }
              className="rounded p-1 text-[var(--danger)] hover:bg-[var(--danger-bg)]"
              aria-label="Remover bloco"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {isExpanded && (
          <div className="border-t border-[var(--divider)] p-3 space-y-3">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                  Tipo de bloco
                </label>
                <TonalSelect
                  value={blk.kind}
                  onChange={(val) => updateBlock({ kind: val as SystemBlockKind })}
                  options={BLOCK_KIND_OPTIONS}
                  surface="surface"
                  size="xs"
                  className="mt-1 w-full"
                />
              </div>
              <div>
                <label
                  className="block text-[11px] font-medium text-[var(--text-secondary)]"
                  title="Identificador usado nas fórmulas (ex.: FOR, PV, CA)"
                >
                  Chave (@variável)
                </label>
                <input
                  type="text"
                  value={blk.key}
                  onChange={(e) =>
                    updateBlock({ key: e.target.value.replace(/\s+/g, '_') })
                  }
                  placeholder="Ex: FOR, pv, CA"
                  className="font-mono-num mt-1 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                  Nome exibido na ficha
                </label>
                <input
                  type="text"
                  value={blk.label}
                  onChange={(e) => updateBlock({ label: e.target.value })}
                  className="mt-1 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                />
              </div>
            </div>

            {/* Kind-specific settings */}
            {blk.kind === 'attribute' && (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                    Valor inicial
                  </label>
                  <input
                    type="number"
                    value={blk.defaultValue ?? 0}
                    onChange={(e) =>
                      updateBlock({ defaultValue: Number(e.target.value) || 0 })
                    }
                    className="font-mono-num mt-1 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                    Botão de rolagem na ficha (opcional)
                  </label>
                  <input
                    type="text"
                    value={blk.rollFormula || ''}
                    onChange={(e) => updateBlock({ rollFormula: e.target.value })}
                    placeholder="Ex: 1d20 + @FOR"
                    className="font-mono-num mt-1 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                  />
                  <FormulaSyntaxBar
                    allowDice
                    onInsert={(s) =>
                      updateBlock({ rollFormula: `${blk.rollFormula || ''}${s}` })
                    }
                  />
                </div>
              </div>
            )}

            {blk.kind === 'derived' && (
              <div className="space-y-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                    Fórmula de cálculo (suporta parênteses, if(), floor(), sum()...)
                  </label>
                  <input
                    type="text"
                    value={blk.formula || ''}
                    onChange={(e) => updateBlock({ formula: e.target.value })}
                    placeholder="Ex: floor((FOR - 10) / 2)"
                    className="font-mono-num mt-1 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                  />
                  {formulaErr && (
                    <p className="mt-1 text-[11px] text-[var(--danger)]">{formulaErr}</p>
                  )}
                  <FormulaSyntaxBar
                    onInsert={(s) =>
                      updateBlock({ formula: `${blk.formula || ''}${s}` })
                    }
                  />
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                      Prefixo/Sufixo (ex: +, kg, m)
                    </label>
                    <input
                      type="text"
                      value={blk.suffix || ''}
                      onChange={(e) => updateBlock({ suffix: e.target.value })}
                      placeholder="Ex: + ou kg"
                      className="font-mono-num mt-1 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                      Botão de rolagem (opcional)
                    </label>
                    <input
                      type="text"
                      value={blk.rollFormula || ''}
                      onChange={(e) => updateBlock({ rollFormula: e.target.value })}
                      placeholder="Ex: 1d20 + @CA"
                      className="font-mono-num mt-1 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>
              </div>
            )}

            {blk.kind === 'resource' && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                      Máximo padrão
                    </label>
                    <input
                      type="number"
                      value={blk.defaultMax ?? 10}
                      onChange={(e) =>
                        updateBlock({ defaultMax: Number(e.target.value) || 0 })
                      }
                      className="font-mono-num mt-1 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                      Fórmula do máximo (aceita parênteses e até dado ex: 1d6 + 6)
                    </label>
                    <input
                      type="text"
                      value={blk.formula || ''}
                      onChange={(e) => updateBlock({ formula: e.target.value })}
                      placeholder="Ex: 10 + (CON * 2) + NIVEL * 3"
                      className="font-mono-num mt-1 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                    />
                    {formulaErr && (
                      <p className="mt-1 text-[11px] text-[var(--danger)]">{formulaErr}</p>
                    )}
                    <FormulaSyntaxBar
                      allowDice
                      onInsert={(s) =>
                        updateBlock({ formula: `${blk.formula || ''}${s}` })
                      }
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                    <Switch
                      size="sm"
                      checked={Boolean(blk.allowNegative)}
                      onChange={(v) => updateBlock({ allowNegative: v })}
                      label="Permitir valor negativo"
                    />
                    <span>Permitir negativo</span>
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                    <Switch
                      size="sm"
                      checked={Boolean(blk.highlightOnCard)}
                      onChange={(v) => updateBlock({ highlightOnCard: v })}
                      label="Destacar no cartão"
                    />
                    <span>Mostrar no cartão da lista</span>
                  </label>
                </div>
              </div>
            )}

            {blk.kind === 'skill' && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                      Atributo/Derivado vinculado
                    </label>
                    <input
                      type="text"
                      value={blk.attributeKey || ''}
                      onChange={(e) => updateBlock({ attributeKey: e.target.value })}
                      placeholder="Ex: FOR ou FOR_MOD"
                      className="font-mono-num mt-1 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                      Graduação inicial
                    </label>
                    <input
                      type="number"
                      value={blk.defaultValue ?? 0}
                      onChange={(e) =>
                        updateBlock({ defaultValue: Number(e.target.value) || 0 })
                      }
                      className="font-mono-num mt-1 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                      Rolagem ao clicar
                    </label>
                    <input
                      type="text"
                      value={blk.rollFormula || ''}
                      onChange={(e) => updateBlock({ rollFormula: e.target.value })}
                      placeholder={`Ex: 1d20 + @${blk.key}`}
                      className="font-mono-num mt-1 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>
                {rollErr && (
                  <p className="text-[11px] text-[var(--danger)]">{rollErr}</p>
                )}
              </div>
            )}

            {blk.kind === 'tracker' && (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                    Estilo visual
                  </label>
                  <TonalSelect
                    value={blk.trackerStyle || 'pips'}
                    onChange={(v) =>
                      updateBlock({ trackerStyle: v as SystemTrackerStyle })
                    }
                    options={TRACKER_STYLE_OPTIONS}
                    surface="surface"
                    size="xs"
                    className="mt-1 w-full"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                    Quantidade / Fatias (1–24)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={24}
                    value={blk.max ?? 6}
                    onChange={(e) =>
                      updateBlock({
                        max: Math.max(1, Math.min(24, Number(e.target.value) || 4)),
                      })
                    }
                    className="font-mono-num mt-1 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                    Fórmula p/ máximo (opcional)
                  </label>
                  <input
                    type="text"
                    value={blk.maxFormula || ''}
                    onChange={(e) => updateBlock({ maxFormula: e.target.value })}
                    placeholder="Ex: 3 + @CON"
                    className="font-mono-num mt-1 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>
            )}

            {blk.kind === 'field' && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                      Formato do campo
                    </label>
                    <TonalSelect
                      value={blk.fieldType || 'text'}
                      onChange={(v) =>
                        updateBlock({ fieldType: v as SystemFieldInputType })
                      }
                      options={FIELD_TYPE_OPTIONS}
                      surface="surface"
                      size="xs"
                      className="mt-1 w-full"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                      Texto de exemplo (placeholder)
                    </label>
                    <input
                      type="text"
                      value={blk.placeholder || ''}
                      onChange={(e) => updateBlock({ placeholder: e.target.value })}
                      className="mt-1 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>
                {blk.fieldType === 'select' && (
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                      Opções separadas por vírgula
                    </label>
                    <input
                      type="text"
                      value={(blk.options || []).join(', ')}
                      onChange={(e) =>
                        updateBlock({
                          options: e.target.value
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        })
                      }
                      placeholder="Ex: Leve, Média, Pesada"
                      className="mt-1 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                )}
              </div>
            )}

            {blk.kind === 'list' && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                      Rótulo do item (ex: Magia, Item)
                    </label>
                    <input
                      type="text"
                      value={blk.itemLabel || ''}
                      onChange={(e) => updateBlock({ itemLabel: e.target.value })}
                      placeholder="Item"
                      className="mt-1 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                      Rolagem opcional do item
                    </label>
                    <input
                      type="text"
                      value={blk.rollFormula || ''}
                      onChange={(e) => updateBlock({ rollFormula: e.target.value })}
                      placeholder="Ex: 1d8 + @FOR_MOD"
                      className="font-mono-num mt-1 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>

                {/* Custom columns builder */}
                <div className="rounded-lg bg-[var(--bg-surface)] p-2.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                      Colunas extras (colunas numéricas permitem usar{' '}
                      <code className="font-mono-num">sum({blk.key}.col)</code>)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const cols = blk.columns || [];
                        const nextCol: SystemListColumnDef = {
                          id: makeId('col'),
                          key: `col${cols.length + 1}`,
                          label: `Coluna ${cols.length + 1}`,
                          type: 'text',
                        };
                        updateBlock({ columns: [...cols, nextCol] });
                      }}
                      className="inline-flex items-center gap-1 rounded bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]"
                    >
                      <Plus className="h-3 w-3" />
                      Coluna
                    </button>
                  </div>
                  {(blk.columns || []).map((col, cIdx) => (
                    <div
                      key={col.id}
                      className="grid grid-cols-1 gap-1.5 sm:grid-cols-[1fr_1fr_110px_auto] items-center"
                    >
                      <input
                        type="text"
                        value={col.key}
                        placeholder="chave (ex: peso)"
                        onChange={(e) =>
                          updateBlock({
                            columns: (blk.columns || []).map((x, i) =>
                              i === cIdx
                                ? { ...x, key: e.target.value.replace(/\s+/g, '_') }
                                : x
                            ),
                          })
                        }
                        className="font-mono-num rounded bg-[var(--bg-subtle)] px-2 py-1 text-[11px]"
                      />
                      <input
                        type="text"
                        value={col.label}
                        placeholder="Rótulo"
                        onChange={(e) =>
                          updateBlock({
                            columns: (blk.columns || []).map((x, i) =>
                              i === cIdx ? { ...x, label: e.target.value } : x
                            ),
                          })
                        }
                        className="rounded bg-[var(--bg-subtle)] px-2 py-1 text-[11px]"
                      />
                      <TonalSelect
                        value={col.type}
                        onChange={(val) =>
                          updateBlock({
                            columns: (blk.columns || []).map((x, i) =>
                              i === cIdx
                                ? { ...x, type: val as SystemListColumnDef['type'] }
                                : x
                            ),
                          })
                        }
                        options={[
                          { value: 'text', label: 'Texto' },
                          { value: 'number', label: 'Número' },
                          { value: 'checkbox', label: 'Sim/Não' },
                        ]}
                        size="xs"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          updateBlock({
                            columns: (blk.columns || []).filter((_, i) => i !== cIdx),
                          })
                        }
                        className="rounded p-1 text-[var(--danger)] hover:bg-[var(--danger-bg)] justify-self-end"
                        aria-label="Remover coluna"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {blk.kind === 'note' && (
              <div className="space-y-2">
                <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                  Texto fixo de regras (deixe vazio para o jogador escrever anotações livres)
                </label>
                <textarea
                  rows={3}
                  value={blk.staticContent || ''}
                  onChange={(e) => updateBlock({ staticContent: e.target.value })}
                  placeholder="Opcional: texto informativo fixo exibido na ficha..."
                  className="w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                />
              </div>
            )}

            {/* Common conditional visibility & span */}
            <div className="grid grid-cols-1 gap-2.5 border-t border-[var(--divider)] pt-2.5 sm:grid-cols-[1fr_140px]">
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                  Exibir somente se (condição opcional)
                </label>
                <input
                  type="text"
                  value={blk.visibleIf || ''}
                  onChange={(e) => updateBlock({ visibleIf: e.target.value })}
                  placeholder="Ex: NIVEL >= 3 && CLASSE == 'Mago'"
                  className="font-mono-num mt-1 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                />
                {visErr && (
                  <p className="mt-1 text-[11px] text-[var(--danger)]">{visErr}</p>
                )}
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                  Largura no grid
                </label>
                <TonalSelect
                  value={String(blk.span || 1)}
                  onChange={(v) =>
                    updateBlock({
                      span:
                        v === 'full' ? 'full' : v === '2' ? 2 : v === '3' ? 3 : 1,
                    })
                  }
                  options={[
                    { value: '1', label: '1 coluna' },
                    { value: '2', label: '2 colunas' },
                    { value: 'full', label: 'Largura total' },
                  ]}
                  surface="surface"
                  size="xs"
                  className="mt-1 w-full"
                />
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderSectionEditor = () => {
    if (!activeTab) return renderMetaEditor();
    return (
      <div className="space-y-4">
        {/* Tab config */}
        <section className="rounded-2xl bg-[var(--bg-surface)] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Configurações da Aba
            </h2>
            <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <Switch
                size="sm"
                checked={Boolean(activeTab.showIdentityHeader)}
                onChange={(v) =>
                  updateTab(activeTab.id, (t) => ({ ...t, showIdentityHeader: v }))
                }
                label="Exibir cabeçalho de retrato/nome nesta aba"
              />
              <span>Mostrar Identidade (Nome/Retrato)</span>
            </label>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                Nome da Aba
              </label>
              <input
                type="text"
                value={activeTab.label}
                onChange={(e) =>
                  updateTab(activeTab.id, (t) => ({ ...t, label: e.target.value }))
                }
                className="mt-1 w-full rounded-lg px-3 py-1.5 text-xs font-medium"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                Condição de exibição da aba (opcional)
              </label>
              <input
                type="text"
                value={activeTab.visibleIf || ''}
                onChange={(e) =>
                  updateTab(activeTab.id, (t) => ({ ...t, visibleIf: e.target.value }))
                }
                placeholder="Ex: NIVEL >= 2"
                className="font-mono-num mt-1 w-full rounded-lg px-3 py-1.5 text-xs"
              />
            </div>
          </div>
        </section>

        {/* Selected Section & Blocks */}
        {activeSection ? (
          <section className="rounded-2xl bg-[var(--bg-surface)] p-4 space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  Título da Seção
                </label>
                <input
                  type="text"
                  value={activeSection.title}
                  onChange={(e) =>
                    updateSection(activeTab.id, activeSection.id, (s) => ({
                      ...s,
                      title: e.target.value,
                    }))
                  }
                  className="mt-1 w-full rounded-lg px-3 py-1.5 text-xs font-medium"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  Colunas de blocos
                </label>
                <TonalSelect
                  value={String(activeSection.columns || 2)}
                  onChange={(v) =>
                    updateSection(activeTab.id, activeSection.id, (s) => ({
                      ...s,
                      columns: v === '3' ? 3 : v === '2' ? 2 : 1,
                    }))
                  }
                  options={[
                    { value: '1', label: '1 coluna' },
                    { value: '2', label: '2 colunas' },
                    { value: '3', label: '3 colunas' },
                  ]}
                  size="xs"
                  className="mt-1 w-full"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  Exibir seção se (opcional)
                </label>
                <input
                  type="text"
                  value={activeSection.visibleIf || ''}
                  onChange={(e) =>
                    updateSection(activeTab.id, activeSection.id, (s) => ({
                      ...s,
                      visibleIf: e.target.value,
                    }))
                  }
                  placeholder="Ex: INSANO == true"
                  className="font-mono-num mt-1 w-full rounded-lg px-3 py-1.5 text-xs"
                />
              </div>
            </div>

            <div className="border-t border-[var(--divider)] pt-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  Blocos da Seção ({activeSection.blocks.length})
                </span>
                <div className="flex flex-wrap gap-1">
                  {BLOCK_KIND_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        const nb = createDefaultBlock(
                          opt.value,
                          activeSection.blocks.length
                        );
                        updateSection(activeTab.id, activeSection.id, (s) => ({
                          ...s,
                          blocks: [...s.blocks, nb],
                        }));
                        setExpandedBlockId(nb.id);
                      }}
                      title={opt.hint}
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--bg-subtle)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]"
                    >
                      <Plus className="h-3 w-3" />
                      {opt.label.split(' ')[0]}
                    </button>
                  ))}
                </div>
              </div>

              {activeSection.blocks.length === 0 ? (
                <div className="rounded-xl bg-[var(--bg-subtle)] px-4 py-6 text-center text-xs text-[var(--text-muted)]">
                  Esta seção está vazia. Use os botões acima para adicionar Atributos, Derivados, Recursos, Perícias, Relógios, Campos, Listas ou Notas.
                </div>
              ) : (
                <div className="space-y-2">
                  {activeSection.blocks.map((blk, idx) =>
                    renderBlockInspector(blk, idx, activeSection, activeTab.id)
                  )}
                </div>
              )}
            </div>
          </section>
        ) : (
          <div className="rounded-2xl bg-[var(--bg-surface)] p-6 text-center text-xs text-[var(--text-muted)]">
            Adicione uma seção à aba no painel Estrutura para começar a criar blocos.
          </div>
        )}
      </div>
    );
  };

  const renderJsonEditor = () => (
    <div className="rounded-2xl bg-[var(--bg-surface)] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Editor JSON Avançado (Schema v2)
          </h2>
          <p className="text-[11px] text-[var(--text-secondary)]">
            Edite toda a árvore de abas, seções, fórmulas e rolagem diretamente e aplique para atualizar a prévia.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={syncJsonFromDraft}
            className="rounded-lg bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]"
          >
            Sincronizar do Visual
          </button>
          <button
            type="button"
            onClick={() => {
              if (applyJsonChanges()) setEditorMode('visual');
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
          >
            <Check className="h-3.5 w-3.5" />
            Aplicar JSON
          </button>
        </div>
      </div>

      {jsonError && (
        <div className="rounded-xl bg-[var(--danger-bg)] px-3 py-2 text-xs text-[var(--danger)]">
          <strong>Erro no JSON:</strong> {jsonError}
        </div>
      )}

      <textarea
        rows={22}
        value={jsonText}
        spellCheck={false}
        onChange={(e) => {
          setJsonText(e.target.value);
          if (jsonError) setJsonError(null);
        }}
        className="font-mono-num w-full rounded-xl bg-[var(--bg-subtle)] p-3 text-xs leading-relaxed"
      />
    </div>
  );

  const renderLivePreview = () => (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[var(--bg-surface)] px-4 py-3">
        <div className="flex items-center gap-2">
          <Eye className="h-4 w-4 text-[var(--text-secondary)]" />
          <div>
            <div className="text-xs font-semibold text-[var(--text-primary)]">
              Prévia Interativa ao Vivo
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              Edite valores, clique em relógios e teste rolagens em tempo real.
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowHiddenPreview((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]"
            title="Alternar visibilidade de blocos ocultos por regra condicional"
          >
            {showHiddenPreview ? (
              <Eye className="h-3 w-3" />
            ) : (
              <EyeOff className="h-3 w-3" />
            )}
            <span>{showHiddenPreview ? 'Mostrando ocultos' : 'Regra real'}</span>
          </button>
          <button
            type="button"
            onClick={() => setPreviewChar(createSandboxCharacter(draft, schema))}
            className="inline-flex items-center gap-1 rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]"
            title="Restaurar valores padrão do sistema"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Resetar</span>
          </button>
        </div>
      </div>

      <DynamicSystemSheetBody
        character={previewChar}
        plugin={draft}
        schema={schema}
        onChangeCharacter={setPreviewChar}
        previewMode
        showHiddenInPreview={showHiddenPreview}
      />
    </div>
  );

  return (
    <div className="mx-auto w-full max-w-7xl space-y-4 pb-12">
      {/* Top Bar */}
      <div className="sticky top-14 z-20 -mx-2 flex flex-wrap items-center justify-between gap-2.5 bg-[var(--bg-canvas)]/95 px-2 py-3 backdrop-blur-sm md:top-0">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]"
            aria-label="Voltar para plugins"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-base sm:text-lg font-semibold tracking-tight text-[var(--text-primary)]">
              Estúdio de Sistema · {draft.name || 'Sem nome'}
            </h1>
            <p className="truncate text-[11px] text-[var(--text-secondary)]">
              Modo Híbrido (Visual + JSON) · Prévia ao vivo
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowTemplateModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] whitespace-nowrap"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Modelos</span>
          </button>
          <button
            type="button"
            onClick={() => setShowGuide((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              showGuide
                ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                : 'bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]'
            }`}
          >
            <HelpCircle className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Guia Rápido</span>
          </button>

          <div className="inline-flex rounded-lg bg-[var(--bg-subtle)] p-0.5">
            <button
              type="button"
              onClick={() => {
                handleSwitchMode('visual');
                setMobilePane('editor');
              }}
              className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                editorMode === 'visual'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              Visual
            </button>
            <button
              type="button"
              onClick={() => {
                handleSwitchMode('json');
                setMobilePane('editor');
              }}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                editorMode === 'json'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              <Code2 className="h-3 w-3" />
              <span>JSON</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] whitespace-nowrap"
          >
            <Check className="h-3.5 w-3.5" />
            <span>Salvar Sistema</span>
          </button>
        </div>
      </div>

      {/* Collapsible Formula & Field Quick Reference */}
      {showGuide && (
        <div className="rounded-2xl bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3 border border-[var(--divider)]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
              <BookOpen className="h-4 w-4" />
              <span>Guia Rápido de Fórmulas, Campos e Dados</span>
            </div>
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="rounded-lg p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              aria-label="Fechar guia"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3 text-xs text-[var(--text-secondary)] leading-relaxed">
            <div className="rounded-xl bg-[var(--bg-subtle)] p-3 space-y-1">
              <div className="font-semibold text-[var(--text-primary)]">
                Parênteses & Variáveis
              </div>
              <p>
                Sim! Parênteses funcionam normalmente para controlar a ordem das contas:
                {' '}<code className="font-mono-num text-[var(--text-primary)]">floor((FOR - 10) / 2)</code>.
                Use a <strong>Chave</strong> do bloco com ou sem <code className="font-mono-num">@</code> (ex.:{' '}
                <code className="font-mono-num">@CON</code>, <code className="font-mono-num">NIVEL</code>,{' '}
                <code className="font-mono-num">sum(inventario.peso)</code>).
              </p>
            </div>
            <div className="rounded-xl bg-[var(--bg-subtle)] p-3 space-y-1">
              <div className="font-semibold text-[var(--text-primary)]">
                Dados como <code className="font-mono-num">1d6+6</code> na Vida?
              </div>
              <p>
                Em <strong>Rolagens e Atalhos</strong>, <code className="font-mono-num">1d6 + 6</code> ou{' '}
                <code className="font-mono-num">2d20kh1 + @FOR_MOD</code> rolam os dados na hora.
                Se colocar <code className="font-mono-num">1d6 + 6</code> na fórmula de máximo de um{' '}
                <strong>Recurso</strong> (ex.: PV), a ficha exibe um botão{' '}
                <span className="inline-flex items-center gap-1 font-medium text-[var(--text-primary)]">
                  <Dices className="h-3 w-3 inline" /> Rolar (1d6+6)
                </span>{' '}
                para sortear o máximo daquele personagem!
              </p>
            </div>
            <div className="rounded-xl bg-[var(--bg-subtle)] p-3 space-y-1">
              <div className="font-semibold text-[var(--text-primary)]">
                Regras Condicionais
              </div>
              <p>
                Use <code className="font-mono-num text-[var(--text-primary)]">if(cond, sim, nao)</code> em
                fórmulas (ex.: <code className="font-mono-num">if(ESCUDO, 2, 0)</code>) e comparações
                (<code className="font-mono-num">== != &lt; &gt; &amp;&amp; ||</code>) em{' '}
                <strong>Exibir somente se</strong> para revelar abas ou blocos só quando o nível ou condição cumprir a regra.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Segmented Switcher */}
      <div className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--bg-subtle)] p-1 lg:hidden">
        <button
          type="button"
          onClick={() => setMobilePane('structure')}
          className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition-colors ${
            mobilePane === 'structure'
              ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
              : 'text-[var(--text-secondary)]'
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          <span>Estrutura</span>
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('editor')}
          className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition-colors ${
            mobilePane === 'editor'
              ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
              : 'text-[var(--text-secondary)]'
          }`}
        >
          <Code2 className="h-3.5 w-3.5" />
          <span>{editorMode === 'json' ? 'JSON' : 'Blocos'}</span>
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('preview')}
          className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition-colors ${
            mobilePane === 'preview'
              ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
              : 'text-[var(--text-secondary)]'
          }`}
        >
          <Eye className="h-3.5 w-3.5" />
          <span>Prévia</span>
        </button>
      </div>

      {/* Multi-pane Workspace */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[250px_minmax(0,1.15fr)_minmax(0,1fr)] items-start">
        <div className={mobilePane === 'structure' ? 'block' : 'hidden lg:block'}>
          {renderStructurePane()}
        </div>

        <div className={`min-w-0 ${mobilePane === 'editor' ? 'block' : 'hidden lg:block'}`}>
          {editorMode === 'json'
            ? renderJsonEditor()
            : selectedTarget === 'meta'
            ? renderMetaEditor()
            : renderSectionEditor()}
        </div>

        <div className={`min-w-0 ${mobilePane === 'preview' ? 'block' : 'hidden lg:block'}`}>
          {renderLivePreview()}
        </div>
      </div>

      {/* Ready-to-use Templates Modal */}
      {showTemplateModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowTemplateModal(false);
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Modelos prontos de sistema"
        >
          <div className="w-full max-w-2xl rounded-2xl bg-[var(--bg-surface)] p-5 sm:p-6 shadow-2xl max-h-[88dvh] overflow-y-auto space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  Modelos Prontos de Sistema
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Escolha um ponto de partida estruturado e personalize abas, fórmulas e blocos à vontade.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowTemplateModal(false)}
                className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                aria-label="Fechar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {SYSTEM_TEMPLATES.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleApplyTemplate(preset.id)}
                  className="flex flex-col justify-between rounded-xl bg-[var(--bg-subtle)] p-4 text-left hover:bg-[var(--bg-subtle-hover)] transition-colors space-y-2"
                >
                  <div>
                    <div className="text-sm font-semibold text-[var(--text-primary)]">
                      {preset.name}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                      {preset.tagline}
                    </p>
                  </div>
                  <div className="font-mono-num text-[11px] text-[var(--text-muted)]">
                    {(preset.schema.tabs || []).length} abas ·{' '}
                    {preset.schema.diceShortcuts.length} atalhos de dado
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
