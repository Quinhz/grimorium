import {
  CORE_GRIMORIO_PLUGIN_ID,
  CUSTOM_SPELLS_KEY,
  SETTINGS_STORAGE_KEY,
  SPELL_HEADER_MAP,
  STORAGE_KEY,
  USER_STORAGE_KEY,
} from '../data/constants';
import { buildInitialCustomData } from '../data/plugins';
import type {
  AppSettings,
  BookRecord,
  Character,
  Equipment,
  ExtraInfo,
  Persona,
  PluginDefinition,
  ShadowEssence,
  Spell,
  UserProfile,
} from '../types';

export function uid(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function defaultExtra(): ExtraInfo {
  return {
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
  };
}

export function defaultEquipment(): Equipment {
  return {
    weapon: { name: '', damage: '', range: '', effect: '' },
    secondaryAttack: { name: '', damage: '', range: '', effect: '' },
    armor: { name: '', rd: 0, effect: '' },
    accessory: { name: '', effect: '' },
    mixedEquip: '',
    items: [],
    feats: '',
  };
}

export function defaultShadowEssence(): ShadowEssence {
  return {
    naturalAbility: '',
    pmBonus: 0,
    spells: [],
  };
}

export function newCharacter(plugin?: PluginDefinition): Character {
  const isCustomSystem = Boolean(
    plugin && plugin.id !== CORE_GRIMORIO_PLUGIN_ID && plugin.systemSchema
  );

  const base: Character = {
    id: uid(),
    systemId: plugin?.id || CORE_GRIMORIO_PLUGIN_ID,
    creationMode: !isCustomSystem,
    name: '',
    class: '',
    level: 1,
    xp: 0,
    arcana: '',
    player: '',
    attributes: { FOR: 1, MAG: 1, TEC: 1, AGI: 1, VIT: 1, SOR: 1 },
    pv: { current: 31, max: 31, maxBonus: 0 },
    energia: { current: 1, max: 1, maxBonus: 0 },
    iniciativaBonus: 0,
    rd: 0,
    ptsAspec: 4,
    luckCharges: 1,
    deathDoors: 3,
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
    equipment: defaultEquipment(),
    confidants: [],
    extra: { ...defaultExtra(), pr: 5 },
    portraitImage: '',
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  if (isCustomSystem && plugin?.systemSchema) {
    base.customData = buildInitialCustomData(plugin.systemSchema, 1);
  }

  return recalcCharacter(base);
}

export function newPersona(charLevel = 1): Persona {
  const lvl = Math.max(1, Number(charLevel) || 1);
  return {
    id: uid(),
    name: '',
    level: lvl,
    pm: 5 + lvl,
    pmBonus: 0,
    conviction: '',
    naturalAbility: '',
    types: [],
    resistances: [],
    weaknesses: [],
    nullifies: [],
    reflects: [],
    drains: [],
    spells: [],
  };
}

export function newSpell(): Spell {
  return {
    name: '',
    type: '',
    category: '',
    tier: 0,
    range: '',
    target: '',
    uses: '',
    repress: '',
    effect: '',
  };
}

export function copySpell(s: Partial<Spell>): Spell {
  return {
    name: String(s.name || ''),
    type: String(s.type || ''),
    category: String(s.category || ''),
    tier: Number(s.tier) || 0,
    range: String(s.range || ''),
    target: String(s.target || ''),
    uses: String(s.uses || ''),
    repress: String(s.repress || ''),
    effect: String(s.effect || ''),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function normalizeCharacter(raw: any): Character {
  const def = newCharacter();
  const src = raw || {};
  const attrs = { ...def.attributes, ...(src.attributes || {}) };
  const c: Character = {
    ...def,
    ...src,
    id: src.id || uid(),
    systemId: typeof src.systemId === 'string' && src.systemId ? src.systemId : CORE_GRIMORIO_PLUGIN_ID,
    creationMode: src.creationMode === undefined ? false : Boolean(src.creationMode),
    level: Math.max(1, Number(src.level) || 1),
    xp: Math.max(0, Number(src.xp) || 0),
    attributes: attrs,
    pv: { ...def.pv, ...(src.pv || {}) },
    energia: { ...def.energia, ...(src.energia || {}) },
    luckCharges:
      src.luckCharges !== undefined
        ? Math.max(0, Number(src.luckCharges) || 0)
        : Math.max(0, Number(attrs.SOR) || 0),
    deathDoors:
      src.deathDoors !== undefined
        ? Math.max(0, Math.min(3, Number(src.deathDoors) || 0))
        : 3,
    social: { ...def.social, ...(src.social || {}) },
    socialTitles: { ...def.socialTitles, ...(src.socialTitles || {}) },
    extra: {
      ...defaultExtra(),
      ...(src.extra || {}),
    },
    equipment: {
      ...defaultEquipment(),
      ...(src.equipment || {}),
      weapon: { ...defaultEquipment().weapon, ...((src.equipment || {}).weapon || {}) },
      secondaryAttack: {
        ...defaultEquipment().secondaryAttack,
        ...((src.equipment || {}).secondaryAttack || {}),
      },
      armor: { ...defaultEquipment().armor, ...((src.equipment || {}).armor || {}) },
      accessory: { ...defaultEquipment().accessory, ...((src.equipment || {}).accessory || {}) },
      items: Array.isArray((src.equipment || {}).items) ? src.equipment.items : [],
    },
    aspects:
      Array.isArray(src.aspects) && src.aspects.length === 4
        ? [src.aspects[0] || '', src.aspects[1] || '', src.aspects[2] || '', src.aspects[3] || '']
        : ['', '', '', ''],
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    personas: (Array.isArray(src.personas) ? src.personas : []).map((p: any) => ({
      id: p.id || uid(),
      name: p.name || '',
      level: Math.max(1, Number(p.level) || 1),
      pm: p.pm ?? 6,
      pmBonus: Number(p.pmBonus ?? Math.max(0, (p.pm ?? 6) - 5 - (p.level || 1))) || 0,
      conviction: p.conviction || '',
      naturalAbility: p.naturalAbility || '',
      types: Array.isArray(p.types) ? p.types : [],
      resistances: Array.isArray(p.resistances)
        ? p.resistances
        : p.resistance
        ? [p.resistance]
        : [],
      weaknesses: Array.isArray(p.weaknesses)
        ? p.weaknesses
        : p.weakness
        ? [p.weakness]
        : [],
      nullifies: Array.isArray(p.nullifies) ? p.nullifies : [],
      reflects: Array.isArray(p.reflects) ? p.reflects : [],
      drains: Array.isArray(p.drains) ? p.drains : [],
      spells: (Array.isArray(p.spells) ? p.spells : []).map(copySpell),
    })),
    shadowEssence: src.shadowEssence
      ? {
          naturalAbility: String(src.shadowEssence.naturalAbility || ''),
          pmBonus: Number(src.shadowEssence.pmBonus) || 0,
          spells: (Array.isArray(src.shadowEssence.spells)
            ? src.shadowEssence.spells
            : []
          ).map(copySpell),
        }
      : undefined,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    confidants: (Array.isArray(src.confidants) ? src.confidants : []).map((cf: any) => ({
      arcana: cf.arcana || '',
      name: cf.name || '',
      rank: Number(cf.rank) || 1,
    })),
    customData: src.customData
      ? {
          archetype: String(src.customData.archetype || ''),
          attributes:
            src.customData.attributes && typeof src.customData.attributes === 'object'
              ? { ...src.customData.attributes }
              : {},
          resources:
            src.customData.resources && typeof src.customData.resources === 'object'
              ? { ...src.customData.resources }
              : {},
          skills:
            src.customData.skills && typeof src.customData.skills === 'object'
              ? { ...src.customData.skills }
              : {},
          fields:
            src.customData.fields && typeof src.customData.fields === 'object'
              ? { ...src.customData.fields }
              : {},
          lists:
            src.customData.lists && typeof src.customData.lists === 'object'
              ? { ...src.customData.lists }
              : {},
          notes: String(src.customData.notes || ''),
          trackers:
            src.customData.trackers && typeof src.customData.trackers === 'object'
              ? { ...src.customData.trackers }
              : undefined,
          toggles:
            src.customData.toggles && typeof src.customData.toggles === 'object'
              ? { ...src.customData.toggles }
              : undefined,
        }
      : undefined,
    ptsAspec: src.ptsAspec ?? 4,
    iniciativaBonus: src.iniciativaBonus ?? 0,
    rd: src.rd ?? 0,
  };
  return recalcCharacter(c);
}

export function recalcCharacter(c: Character): Character {
  if (c.systemId && c.systemId !== CORE_GRIMORIO_PLUGIN_ID) {
    return {
      ...c,
      updatedAt: Date.now(),
    };
  }

  const vit = Number(c.attributes.VIT || 0);
  const lvl = Math.max(1, Number(c.level || 1));

  const pvMax = 25 + (5 + vit) * lvl + Number(c.pv.maxBonus || 0);
  let pvCurrent = Number(c.pv.current ?? 0);
  if (c.creationMode) {
    pvCurrent = Math.max(0, Math.min(pvMax, pvCurrent));
  }

  const enMax = vit + Math.floor(lvl / 2) + Number(c.energia.maxBonus || 0);
  let enCurrent = Number(c.energia.current ?? 0);
  if (c.creationMode) {
    enCurrent = Math.max(0, Math.min(enMax, enCurrent));
  }

  const personas = c.personas.map((p) => ({
    ...p,
    pm: Math.max(0, 5 + Number(p.level || 1) + Number(p.pmBonus || 0)),
  }));

  return {
    ...c,
    pv: { ...c.pv, max: pvMax, current: pvCurrent },
    energia: { ...c.energia, max: enMax, current: enCurrent },
    personas,
    updatedAt: Date.now(),
  };
}

export function loadCharacters(): Character[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const data = JSON.parse(raw);
    return (Array.isArray(data.characters) ? data.characters : []).map(normalizeCharacter);
  } catch {
    return [];
  }
}

export function saveCharacters(characters: Character[]): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ characters }));
    return true;
  } catch {
    return false;
  }
}

export function loadSettings(): AppSettings {
  const defaults: AppSettings = {
    template: 'single',
    splitRatio: 0.5,
    theme: 'light',
    showWelcome: true,
    mobileFabPosition: 'right',
  };
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    const theme =
      parsed.theme === 'dark' || parsed.theme === 'yuki' || parsed.theme === 'sibyl'
        ? 'dark'
        : 'light';
    const fabPos =
      parsed.mobileFabPosition === 'left' ||
      parsed.mobileFabPosition === 'center' ||
      parsed.mobileFabPosition === 'right'
        ? parsed.mobileFabPosition
        : 'right';
    return {
      template: parsed.template === 'split' ? 'split' : 'single',
      splitRatio: typeof parsed.splitRatio === 'number' ? parsed.splitRatio : 0.5,
      theme: parsed.theme === 'alpha' ? 'light' : theme,
      showWelcome:
        typeof parsed.showWelcome === 'boolean' ? parsed.showWelcome : true,
      mobileFabPosition: fabPos,
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage errors
  }
}

export function loadUser(): UserProfile {
  try {
    const raw = localStorage.getItem(USER_STORAGE_KEY);
    if (!raw) return { pfp: '', username: '' };
    const parsed = JSON.parse(raw);
    return { pfp: parsed.pfp || '', username: parsed.username || '' };
  } catch {
    return { pfp: '', username: '' };
  }
}

export function saveUser(user: UserProfile): boolean {
  try {
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
    return true;
  } catch {
    return false;
  }
}

export function loadCustomSpells(): Spell[] {
  try {
    const raw = localStorage.getItem(CUSTOM_SPELLS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(copySpell) : [];
  } catch {
    return [];
  }
}

export function saveCustomSpells(spells: Spell[]): boolean {
  try {
    localStorage.setItem(CUSTOM_SPELLS_KEY, JSON.stringify(spells));
    return true;
  } catch {
    return false;
  }
}

/* ---------- IndexedDB for Reference Books (PDFs) ---------- */
function openBooksDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('grimorio_books', 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains('books')) {
        req.result.createObjectStore('books', { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function booksDBList(): Promise<BookRecord[]> {
  const db = await openBooksDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('books', 'readonly');
    const req = tx.objectStore('books').getAll();
    req.onsuccess = () => resolve((req.result as BookRecord[]) || []);
    req.onerror = () => reject(req.error);
  });
}

export async function booksDBGet(id: string): Promise<BookRecord | undefined> {
  const db = await openBooksDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('books', 'readonly');
    const req = tx.objectStore('books').get(id);
    req.onsuccess = () => resolve(req.result as BookRecord | undefined);
    req.onerror = () => reject(req.error);
  });
}

export async function booksDBAdd(name: string, blob: Blob): Promise<string> {
  const db = await openBooksDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('books', 'readwrite');
    const id = uid();
    tx.objectStore('books').put({ id, name, blob, addedAt: Date.now() });
    tx.oncomplete = () => resolve(id);
    tx.onerror = () => reject(tx.error);
  });
}

export async function booksDBDelete(id: string): Promise<void> {
  const db = await openBooksDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('books', 'readwrite');
    tx.objectStore('books').delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/* ---------- CSV Presets ---------- */
function parseCSVRows(text: string): string[][] {
  const normalized = String(text || '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let i = 0;
  while (i < normalized.length) {
    const ch = normalized[i];
    if (inQuotes) {
      if (ch === '"') {
        if (normalized[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      field += ch;
      i++;
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      i++;
      continue;
    }
    if (ch === ',') {
      row.push(field);
      field = '';
      i++;
      continue;
    }
    if (ch === '\n') {
      row.push(field);
      field = '';
      rows.push(row);
      row = [];
      i++;
      continue;
    }
    field += ch;
    i++;
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

export function parseSpellCSV(text: string): Spell[] {
  const allRows = parseCSVRows(text).filter(
    (r) => r.length > 0 && !String(r[0] || '').trim().startsWith('#')
  );
  if (allRows.length < 2) return [];
  const headers = allRows[0].map((h) => String(h || '').trim().toLowerCase());
  const out: Spell[] = [];
  for (let i = 1; i < allRows.length; i++) {
    const row = allRows[i];
    const obj: Record<string, string> = {};
    headers.forEach((h, j) => {
      const key = String(SPELL_HEADER_MAP[h] || h);
      obj[key] = row[j] !== undefined ? row[j] : '';
    });
    if (!obj.name && !obj.effect && !obj.type && !obj.category) continue;
    out.push(copySpell(obj as unknown as Partial<Spell>));
  }
  return out;
}

async function tryFetchSpellCSV(path: string): Promise<Spell[] | null> {
  try {
    const res = await fetch(path, { cache: 'no-store' });
    if (!res.ok) return null;
    const text = await res.text();
    if (!text.trim() || text.trim().startsWith('<!')) return null;
    return parseSpellCSV(text);
  } catch {
    return null;
  }
}

export async function loadSpellPresets(): Promise<Spell[]> {
  let all: Spell[] = [];
  const single = await tryFetchSpellCSV('spells.csv');
  if (single) all = all.concat(single);

  try {
    const mRes = await fetch('spells/index.json', { cache: 'no-store' });
    if (mRes.ok) {
      const list = await mRes.json();
      if (Array.isArray(list)) {
        for (const fname of list) {
          if (typeof fname !== 'string') continue;
          const csv = await tryFetchSpellCSV('spells/' + fname);
          if (csv) all = all.concat(csv);
        }
      }
    }
  } catch {
    // optional directory
  }
  return all;
}

export function exportCharacterJSON(c: Character): void {
  const data = JSON.stringify(c, null, 2);
  const blob = new Blob([data], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const safe = (c.name || 'sem-nome').replace(/[^\w\-À-ÿ]+/g, '-').slice(0, 40);
  a.download = `personagem-${safe}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
