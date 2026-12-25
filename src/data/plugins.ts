import {
  CORE_GRIMORIO_PLUGIN_ID,
  CORE_MSG_PLUGIN_ID,
  CORE_MUSGA_PLUGIN_ID,
  CORE_ZAI_PLUGIN_ID,
  PLUGINS_STORAGE_KEY,
} from './constants';
import type {
  CustomCharacterData,
  CustomSystemSchema,
  PluginDefinition,
} from '../types';
import {
  buildSystemContext,
  evaluateScalarFormula,
  extractLegacySectionCompat,
  normalizeTabsStructure,
  sanitizeJsonValue,
} from '../utils/systemEngine';
import { SYSTEM_TEMPLATES } from './systemTemplates';

function makeId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export const CORE_GRIMORIO_PLUGIN: PluginDefinition = {
  id: CORE_GRIMORIO_PLUGIN_ID,
  name: 'Grimório do Coração (V4.19)',
  version: '4.19.0',
  author: 'Core System',
  description:
    'Sistema oficial integrado: atributos, derivados (PV, Energia com fadiga, Cargas de Sorte, Portas da Morte), Aspectos, Sociais (0–V), Personas (até 16 magias), Essência Cognitiva, Equipamento e Confidentes.',
  origin: 'core',
  kind: 'system',
  enabled: true,
  builtin: true,
  coreSettings: {
    useNativeSpellCatalog: true,
    strictCreationHints: true,
  },
  updatedAt: 0,
};

export const CORE_MSG_PLUGIN: PluginDefinition = {
  id: CORE_MSG_PLUGIN_ID,
  name: 'MSG',
  version: '1.0.0',
  author: 'Core Module',
  description:
    'Mensageiro ponto a ponto estilo WhatsApp/SMS sem servidor externo. Adicione chats por QR Code para trocar mensagens e pistas em tempo real durante a história.',
  origin: 'core',
  kind: 'module',
  enabled: true,
  builtin: true,
  coreSettings: {
    notifyOnIncoming: true,
    allowImages: true,
  },
  updatedAt: 0,
};

export const CORE_MUSGA_PLUGIN: PluginDefinition = {
  id: CORE_MUSGA_PLUGIN_ID,
  name: 'Musga',
  version: '1.0.0',
  author: 'Core Module',
  description:
    'Mesa sonora e gerenciador de áudios para RPG com visualização de capa. Permite que o Mestre organize músicas ambiente e efeitos e sincronize a reprodução ao vivo com os jogadores na Mesa.',
  origin: 'core',
  kind: 'module',
  enabled: true,
  builtin: true,
  coreSettings: {
    syncWithMesa: true,
    notifyOnTrackChange: true,
  },
  updatedAt: 0,
};

export const CORE_ZAI_PLUGIN: PluginDefinition = {
  id: CORE_ZAI_PLUGIN_ID,
  name: 'Zai',
  version: '0.1.0-beta',
  author: 'Core Module',
  description:
    'Modo de escrita minimalista e gestão de conhecimento no Diário com Live Preview em Markdown, [[WikiLinks]], pastas, atalho Ctrl+K, painel de conexões e grafo interativo.',
  origin: 'core',
  kind: 'module',
  enabled: true,
  builtin: true,
  coreSettings: {
    defaultInJournal: false,
    showConnectionsPanel: true,
    enableSpellcheck: false,
  },
  updatedAt: 0,
};

/**
 * Projects any legacy v1 CustomSystemSchema into a structured v2 tabs[] tree
 * without losing keys or character bindings, and ensures flat arrays stay synced.
 */
export function ensureV2Schema(rawSchema?: Partial<CustomSystemSchema>): CustomSystemSchema {
  const src: Partial<CustomSystemSchema> = rawSchema || {};
  const metaLabel = String(src.metaLabel || 'Classe / Arquétipo');
  const levelLabel = String(src.levelLabel || 'Nível');

  const legacyAttrs = Array.isArray(src.attributes)
    ? src.attributes.map((a) => ({
        id: a.id || makeId(),
        key: String(a.key || 'ATR').trim().slice(0, 24),
        label: String(a.label || a.key || 'Atributo'),
        defaultValue: Number(a.defaultValue) || 0,
      }))
    : [];

  const legacyRes = Array.isArray(src.resources)
    ? src.resources.map((r) => ({
        id: r.id || makeId(),
        key: String(r.key || 'res').trim(),
        label: String(r.label || 'Recurso'),
        defaultMax: Number(r.defaultMax) || 10,
        formula: r.formula ? String(r.formula) : '',
        allowNegative: Boolean(r.allowNegative),
      }))
    : [];

  const legacySkills = Array.isArray(src.skills)
    ? src.skills.map((s) => ({
        id: s.id || makeId(),
        name: String(s.name || 'Perícia'),
        defaultValue: Number(s.defaultValue) || 0,
        attributeKey: s.attributeKey || '',
      }))
    : [];

  const legacyFields = Array.isArray(src.fields)
    ? src.fields.map((f) => ({
        id: f.id || makeId(),
        key: String(f.key || 'campo').trim(),
        label: String(f.label || 'Campo'),
        multiline: Boolean(f.multiline),
        placeholder: f.placeholder || '',
      }))
    : [];

  const legacyLists = Array.isArray(src.lists)
    ? src.lists.map((l) => ({
        id: l.id || makeId(),
        key: String(l.key || 'lista').trim(),
        label: String(l.label || 'Lista'),
        itemLabel: l.itemLabel || 'Item',
      }))
    : [];

  const diceShortcuts = Array.isArray(src.diceShortcuts)
    ? src.diceShortcuts.map((d) => ({
        id: d.id || makeId(),
        label: String(d.label || 'Rolagem'),
        qty: Math.max(1, Number(d.qty) || 1),
        sides: Math.max(2, Number(d.sides) || 20),
        modFormula: d.modFormula || '0',
        expression: d.expression ? String(d.expression) : undefined,
      }))
    : [];

  if (Array.isArray(src.tabs) && src.tabs.length > 0) {
    const cleanTabs = normalizeTabsStructure(src.tabs);
    const syncedCompat = extractLegacySectionCompat(cleanTabs);
    return {
      schemaVersion: 2,
      metaLabel,
      levelLabel,
      cardMetrics: Array.isArray(src.cardMetrics)
        ? src.cardMetrics.map(String).slice(0, 3)
        : undefined,
      tabs: cleanTabs,
      attributes: syncedCompat.attributes.length > 0 ? syncedCompat.attributes : legacyAttrs,
      resources: syncedCompat.resources.length > 0 ? syncedCompat.resources : legacyRes,
      skills: syncedCompat.skills.length > 0 ? syncedCompat.skills : legacySkills,
      fields: syncedCompat.fields.length > 0 ? syncedCompat.fields : legacyFields,
      lists: syncedCompat.lists.length > 0 ? syncedCompat.lists : legacyLists,
      diceShortcuts,
    };
  }

  // Convert legacy v1 structure cleanly into v2 tabs
  const tabs: CustomSystemSchema['tabs'] = [
    {
      id: 'tab-identidade',
      label: 'Identidade',
      showIdentityHeader: true,
      columns: 1,
      sections:
        legacyFields.length > 0
          ? [
              {
                id: 'sec-campos',
                title: 'Campos do Personagem',
                columns: 2,
                blocks: legacyFields.map((f) => ({
                  id: f.id,
                  kind: 'field',
                  key: f.key,
                  label: f.label,
                  fieldType: f.multiline ? 'textarea' : 'text',
                  placeholder: f.placeholder || '',
                  span: f.multiline ? 'full' : 1,
                })),
              },
            ]
          : [],
    },
    {
      id: 'tab-atributos',
      label: 'Atributos & Recursos',
      columns: 1,
      sections: [
        ...(legacyAttrs.length > 0
          ? [
              {
                id: 'sec-atributos',
                title: 'Atributos',
                columns: 3 as const,
                blocks: legacyAttrs.map((a) => ({
                  id: a.id,
                  kind: 'attribute' as const,
                  key: a.key,
                  label: a.label,
                  defaultValue: a.defaultValue,
                })),
              },
            ]
          : []),
        ...(legacyRes.length > 0
          ? [
              {
                id: 'sec-recursos',
                title: 'Recursos',
                columns: 2 as const,
                blocks: legacyRes.map((r, idx) => ({
                  id: r.id,
                  kind: 'resource' as const,
                  key: r.key,
                  label: r.label,
                  defaultMax: r.defaultMax,
                  formula: r.formula || '',
                  allowNegative: Boolean(r.allowNegative),
                  highlightOnCard: idx < 2,
                })),
              },
            ]
          : []),
      ],
    },
    ...(legacySkills.length > 0
      ? [
          {
            id: 'tab-pericias',
            label: 'Perícias',
            columns: 1 as const,
            sections: [
              {
                id: 'sec-pericias',
                title: 'Perícias',
                columns: 2 as const,
                blocks: legacySkills.map((s) => ({
                  id: s.id,
                  kind: 'skill' as const,
                  key: s.name.replace(/\s+/g, '_').toUpperCase(),
                  label: s.name,
                  defaultValue: s.defaultValue,
                  attributeKey: s.attributeKey || '',
                })),
              },
            ],
          },
        ]
      : []),
    ...(legacyLists.length > 0
      ? [
          {
            id: 'tab-listas',
            label: 'Listas & Poderes',
            columns: 1 as const,
            sections: legacyLists.map((l) => ({
              id: `sec-list-${l.id}`,
              title: l.label,
              columns: 1 as const,
              blocks: [
                {
                  id: l.id,
                  kind: 'list' as const,
                  key: l.key,
                  label: l.label,
                  itemLabel: l.itemLabel || 'Item',
                  hasNotes: true,
                },
              ],
            })),
          },
        ]
      : []),
    {
      id: 'tab-notas',
      label: 'Notas',
      columns: 1,
      sections: [
        {
          id: 'sec-notas',
          title: 'Anotações Gerais',
          columns: 1,
          blocks: [
            {
              id: 'b-notas',
              kind: 'note',
              key: 'notas',
              label: 'Anotações Gerais',
              placeholder: 'História, sessões, contatos e observações...',
              rows: 10,
            },
          ],
        },
      ],
    },
  ];

  return {
    schemaVersion: 2,
    metaLabel,
    levelLabel,
    cardMetrics: legacyRes.slice(0, 2).map((r) => r.key),
    tabs,
    attributes: legacyAttrs,
    resources: legacyRes,
    skills: legacySkills,
    fields: legacyFields,
    lists: legacyLists,
    diceShortcuts,
  };
}

export const TEMPLATE_GENERIC_SYSTEM: CustomSystemSchema = ensureV2Schema(
  SYSTEM_TEMPLATES[0].schema
);

export function createEmptyCustomPlugin(templateId = 'd20-fantasia'): PluginDefinition {
  const preset =
    SYSTEM_TEMPLATES.find((t) => t.id === templateId) || SYSTEM_TEMPLATES[0];
  return {
    id: `user:${makeId()}`,
    name: preset.id === 'minimalista-livre' ? 'Novo Sistema Customizado' : preset.name,
    version: '1.0.0',
    author: preset.defaultAuthor || 'Autor',
    description: preset.description,
    origin: 'user',
    kind: 'system',
    enabled: true,
    builtin: false,
    systemSchema: ensureV2Schema(JSON.parse(JSON.stringify(preset.schema))),
    updatedAt: Date.now(),
  };
}

export function normalizePlugin(raw: unknown): PluginDefinition | null {
  if (!raw || typeof raw !== 'object') return null;
  const cleanRaw = sanitizeJsonValue(raw) as Partial<PluginDefinition> | undefined;
  if (!cleanRaw || !cleanRaw.id || typeof cleanRaw.id !== 'string') return null;

  if (cleanRaw.id === CORE_GRIMORIO_PLUGIN_ID) {
    return {
      ...CORE_GRIMORIO_PLUGIN,
      enabled: cleanRaw.enabled !== undefined ? Boolean(cleanRaw.enabled) : true,
      coreSettings: {
        ...CORE_GRIMORIO_PLUGIN.coreSettings,
        ...(cleanRaw.coreSettings || {}),
      },
      updatedAt: Number(cleanRaw.updatedAt) || 0,
    };
  }

  if (cleanRaw.id === CORE_MSG_PLUGIN_ID) {
    return {
      ...CORE_MSG_PLUGIN,
      enabled: cleanRaw.enabled !== undefined ? Boolean(cleanRaw.enabled) : true,
      coreSettings: {
        ...CORE_MSG_PLUGIN.coreSettings,
        ...(cleanRaw.coreSettings || {}),
      },
      updatedAt: Number(cleanRaw.updatedAt) || 0,
    };
  }

  if (cleanRaw.id === CORE_MUSGA_PLUGIN_ID) {
    return {
      ...CORE_MUSGA_PLUGIN,
      enabled: cleanRaw.enabled !== undefined ? Boolean(cleanRaw.enabled) : true,
      coreSettings: {
        ...CORE_MUSGA_PLUGIN.coreSettings,
        ...(cleanRaw.coreSettings || {}),
      },
      updatedAt: Number(cleanRaw.updatedAt) || 0,
    };
  }

  if (cleanRaw.id === CORE_ZAI_PLUGIN_ID) {
    return {
      ...CORE_ZAI_PLUGIN,
      enabled: cleanRaw.enabled !== undefined ? Boolean(cleanRaw.enabled) : true,
      coreSettings: {
        ...CORE_ZAI_PLUGIN.coreSettings,
        ...(cleanRaw.coreSettings || {}),
      },
      updatedAt: Number(cleanRaw.updatedAt) || 0,
    };
  }

  const schema = ensureV2Schema(cleanRaw.systemSchema);

  return {
    id: cleanRaw.id,
    name: String(cleanRaw.name || 'Plugin sem nome'),
    version: String(cleanRaw.version || '1.0.0'),
    author: String(cleanRaw.author || 'Comunidade'),
    description: String(cleanRaw.description || ''),
    origin: cleanRaw.origin === 'core' ? 'core' : 'user',
    kind: cleanRaw.kind === 'module' ? 'module' : 'system',
    enabled: cleanRaw.enabled !== undefined ? Boolean(cleanRaw.enabled) : true,
    builtin: Boolean(cleanRaw.builtin),
    systemSchema: schema,
    updatedAt: Number(cleanRaw.updatedAt) || Date.now(),
  };
}

export function loadPlugins(): PluginDefinition[] {
  try {
    const raw = localStorage.getItem(PLUGINS_STORAGE_KEY);
    const list: PluginDefinition[] = raw
      ? (JSON.parse(raw) as unknown[])
          .map(normalizePlugin)
          .filter((p): p is PluginDefinition => p !== null)
      : [];

    const hasCore = list.some((p) => p.id === CORE_GRIMORIO_PLUGIN_ID);
    const hasMsg = list.some((p) => p.id === CORE_MSG_PLUGIN_ID);
    const hasMusga = list.some((p) => p.id === CORE_MUSGA_PLUGIN_ID);
    const hasZai = list.some((p) => p.id === CORE_ZAI_PLUGIN_ID);
    let merged = list;
    if (!hasMusga) merged = [...merged, CORE_MUSGA_PLUGIN];
    if (!hasZai) merged = [...merged, CORE_ZAI_PLUGIN];
    if (!hasMsg) merged = [CORE_MSG_PLUGIN, ...merged];
    if (!hasCore) merged = [CORE_GRIMORIO_PLUGIN, ...merged];
    return merged;
  } catch {
    return [CORE_GRIMORIO_PLUGIN, CORE_MSG_PLUGIN, CORE_MUSGA_PLUGIN, CORE_ZAI_PLUGIN];
  }
}

export function savePlugins(plugins: PluginDefinition[]): boolean {
  try {
    localStorage.setItem(PLUGINS_STORAGE_KEY, JSON.stringify(plugins));
    return true;
  } catch {
    return false;
  }
}

/**
 * Backward-compatible helper delegating to the AST formula engine.
 * Supports full arithmetic, parentheses, if(), min/max/clamp/floor/ceil, comparisons, and boolean flags.
 */
export function evaluateSystemFormula(
  formula: string | undefined,
  fallback: number,
  attributes: Record<string, number>,
  level: number,
  extraSchema?: CustomSystemSchema,
  extraCustomData?: CustomCharacterData
): number {
  if (!formula || !formula.trim()) return fallback;
  const ctx = buildSystemContext(
    extraSchema || {
      metaLabel: '',
      levelLabel: '',
      attributes: Object.entries(attributes).map(([k, v], i) => ({
        id: `a-${i}`,
        key: k,
        label: k,
        defaultValue: v,
      })),
      resources: [],
      skills: [],
      fields: [],
      lists: [],
      diceShortcuts: [],
    },
    extraCustomData || {
      archetype: '',
      attributes,
      resources: {},
      skills: {},
      fields: {},
      lists: {},
      notes: '',
    },
    { level, name: '', class: '' }
  );
  const res = evaluateScalarFormula(formula, ctx, fallback);
  const num = Number(res.value);
  return Number.isFinite(num) ? num : fallback;
}

export function buildInitialCustomData(schema: CustomSystemSchema, level = 1): CustomCharacterData {
  const v2 = ensureV2Schema(schema);
  const attributes: Record<string, number> = {};
  const resources: Record<string, { current: number; maxBonus: number }> = {};
  const skills: Record<string, number> = {};
  const fields: Record<string, string> = {};
  const lists: CustomCharacterData['lists'] = {};
  const trackers: Record<string, number | boolean[]> = {};
  const toggles: Record<string, boolean> = {};

  for (const tab of v2.tabs || []) {
    for (const sec of tab.sections || []) {
      for (const blk of sec.blocks || []) {
        if (blk.kind === 'attribute') {
          attributes[blk.key] = Number(blk.defaultValue) || 0;
        } else if (blk.kind === 'skill') {
          skills[blk.label] = Number(blk.defaultValue) || 0;
        } else if (blk.kind === 'field') {
          if (blk.fieldType === 'checkbox') {
            toggles[blk.key] = Boolean(blk.defaultBool);
          } else {
            fields[blk.key] = blk.defaultText || '';
          }
        } else if (blk.kind === 'list') {
          lists[blk.key] = [];
        } else if (blk.kind === 'tracker') {
          if (blk.trackerStyle === 'checks') {
            const count = Math.max(1, Math.min(24, Number(blk.max) || 3));
            const initialChecked = Math.max(0, Math.min(count, Number(blk.defaultValue) || 0));
            trackers[blk.key] = Array.from({ length: count }, (_, i) => i < initialChecked);
          } else {
            trackers[blk.key] = Math.max(0, Number(blk.defaultValue) || 0);
          }
        }
      }
    }
  }

  // Also ensure any legacy arrays not in tabs are populated
  for (const a of v2.attributes) {
    if (!(a.key in attributes)) attributes[a.key] = Number(a.defaultValue) || 0;
  }
  for (const s of v2.skills) {
    if (!(s.name in skills)) skills[s.name] = Number(s.defaultValue) || 0;
  }
  for (const f of v2.fields) {
    if (!(f.key in fields) && !(f.key in toggles)) fields[f.key] = '';
  }
  for (const l of v2.lists) {
    if (!(l.key in lists)) lists[l.key] = [];
  }

  const draftCd: CustomCharacterData = {
    archetype: '',
    attributes,
    resources,
    skills,
    fields,
    lists,
    notes: '',
    trackers,
    toggles,
  };

  const ctx = buildSystemContext(v2, draftCd, { level, name: '', class: '' });
  for (const tab of v2.tabs || []) {
    for (const sec of tab.sections || []) {
      for (const blk of sec.blocks || []) {
        if (blk.kind === 'resource') {
          const baseMax = ctx.resourceMaxes[blk.key] ?? Number(blk.defaultMax || 10);
          resources[blk.key] = { current: baseMax, maxBonus: 0 };
        }
      }
    }
  }
  for (const r of v2.resources) {
    if (!(r.key in resources)) {
      const baseMax = ctx.resourceMaxes[r.key] ?? Number(r.defaultMax || 10);
      resources[r.key] = { current: baseMax, maxBonus: 0 };
    }
  }

  return draftCd;
}

export function exportPluginJSON(plugin: PluginDefinition): void {
  const data = JSON.stringify(plugin, null, 2);
  const blob = new Blob([data], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const safe = (plugin.name || 'plugin').replace(/[^\w\-À-ÿ]+/g, '-').slice(0, 40);
  a.download = `plugin-${safe}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

