import { JOURNAL_STORAGE_KEY } from '../data/constants';
import { sanitizeFilename } from './externalShare';
import type { Character, JournalMention, SessionJournalEntry } from '../types';

function makeId(prefix = 'jrn'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatJournalDate(isoDate: string): string {
  if (!isoDate) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  const dt = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(dt.getTime())) return isoDate;
  return dt.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function normalizeMentions(raw: unknown): JournalMention[] {
  if (!Array.isArray(raw)) return [];
  const out: JournalMention[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const m = item as Partial<JournalMention>;
    const name = typeof m.name === 'string' ? m.name.trim() : '';
    const note = typeof m.note === 'string' ? m.note : '';
    if (!name && !note.trim()) continue;
    out.push({
      id: typeof m.id === 'string' && m.id ? m.id : makeId('m'),
      name: name.slice(0, 120),
      note: note.slice(0, 1000),
    });
  }
  return out;
}

export function normalizeJournalEntry(raw: unknown): SessionJournalEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const e = raw as Partial<SessionJournalEntry>;
  const id = typeof e.id === 'string' && e.id ? e.id : makeId();
  const now = Date.now();
  const num =
    e.sessionNumber !== undefined && e.sessionNumber !== null && Number.isFinite(Number(e.sessionNumber))
      ? Math.max(0, Math.floor(Number(e.sessionNumber)))
      : undefined;
  return {
    id,
    title: typeof e.title === 'string' ? e.title.slice(0, 160) : '',
    sessionNumber: num && num > 0 ? num : undefined,
    campaign: typeof e.campaign === 'string' ? e.campaign.slice(0, 80) : '',
    date: typeof e.date === 'string' && e.date ? e.date : todayIsoDate(),
    summary: typeof e.summary === 'string' ? e.summary : '',
    highlights: typeof e.highlights === 'string' ? e.highlights : '',
    npcs: normalizeMentions(e.npcs),
    locations: normalizeMentions(e.locations),
    loot: typeof e.loot === 'string' ? e.loot : '',
    nextSteps: typeof e.nextSteps === 'string' ? e.nextSteps : '',
    characterIds: Array.isArray(e.characterIds)
      ? e.characterIds.filter((cid): cid is string => typeof cid === 'string' && cid.length > 0)
      : [],
    pinned: Boolean(e.pinned),
    createdAt: Number(e.createdAt) || now,
    updatedAt: Number(e.updatedAt) || now,
  };
}

export function loadJournalEntries(): SessionJournalEntry[] {
  try {
    const raw = localStorage.getItem(JOURNAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(normalizeJournalEntry)
      .filter((item): item is SessionJournalEntry => item !== null);
  } catch {
    return [];
  }
}

export function saveJournalEntries(entries: SessionJournalEntry[]): boolean {
  try {
    localStorage.setItem(JOURNAL_STORAGE_KEY, JSON.stringify(entries));
    return true;
  } catch {
    return false;
  }
}

export function createJournalEntry(
  existing: SessionJournalEntry[],
  campaign = ''
): SessionJournalEntry {
  const scoped = campaign
    ? existing.filter((e) => e.campaign.trim().toLowerCase() === campaign.trim().toLowerCase())
    : existing;
  const maxNum = scoped.reduce(
    (max, e) => (e.sessionNumber && e.sessionNumber > max ? e.sessionNumber : max),
    0
  );
  const now = Date.now();
  const nextNum = maxNum + 1;
  return {
    id: makeId(),
    title: `Sessão ${String(nextNum).padStart(2, '0')}`,
    sessionNumber: nextNum,
    campaign: campaign.trim(),
    date: todayIsoDate(),
    summary: '',
    highlights: '',
    npcs: [],
    locations: [],
    loot: '',
    nextSteps: '',
    characterIds: [],
    pinned: false,
    createdAt: now,
    updatedAt: now,
  };
}

export function sortJournalEntries(entries: SessionJournalEntry[]): SessionJournalEntry[] {
  return [...entries].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    const na = a.sessionNumber ?? 0;
    const nb = b.sessionNumber ?? 0;
    if (na !== nb) return nb - na;
    return b.updatedAt - a.updatedAt;
  });
}

export function buildJournalShareText(
  entry: SessionJournalEntry,
  characters: Character[],
  markdown = false
): string {
  const lines: string[] = [];
  const heading = entry.sessionNumber
    ? `${entry.title || `Sessão ${String(entry.sessionNumber).padStart(2, '0')}`}`
    : entry.title || 'Registro de sessão';
  lines.push(markdown ? `# ${heading}` : heading);

  const meta: string[] = [];
  if (entry.sessionNumber) meta.push(`Sessão #${entry.sessionNumber}`);
  if (entry.date) meta.push(formatJournalDate(entry.date));
  if (entry.campaign.trim()) meta.push(entry.campaign.trim());
  if (meta.length > 0) lines.push(meta.join(' · '));

  const linkedChars = entry.characterIds
    .map((id) => characters.find((c) => c.id === id)?.name)
    .filter((name): name is string => Boolean(name && name.trim()));
  if (linkedChars.length > 0) {
    lines.push(markdown ? `**Personagens:** ${linkedChars.join(', ')}` : `Personagens: ${linkedChars.join(', ')}`);
  }

  const pushSection = (title: string, body: string) => {
    const clean = body.trim();
    if (!clean) return;
    lines.push('');
    lines.push(markdown ? `## ${title}` : `${title}:`);
    lines.push(clean);
  };

  pushSection('Resumo', entry.summary);
  pushSection('Acontecimentos e pistas', entry.highlights);

  const npcLines = entry.npcs
    .filter((n) => n.name.trim())
    .map((n) => (n.note.trim() ? `- ${n.name.trim()}: ${n.note.trim()}` : `- ${n.name.trim()}`));
  if (npcLines.length > 0) {
    pushSection('NPCs encontrados', npcLines.join('\n'));
  }

  const locLines = entry.locations
    .filter((l) => l.name.trim())
    .map((l) => (l.note.trim() ? `- ${l.name.trim()}: ${l.note.trim()}` : `- ${l.name.trim()}`));
  if (locLines.length > 0) {
    pushSection('Locais visitados', locLines.join('\n'));
  }

  pushSection('Recompensas / Loot', entry.loot);
  pushSection('Próxima sessão', entry.nextSteps);

  return lines.join('\n').trim();
}

export function downloadJournalMarkdown(
  entry: SessionJournalEntry,
  characters: Character[]
): void {
  const text = buildJournalShareText(entry, characters, true);
  const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
  const baseName = sanitizeFilename(
    entry.title || (entry.sessionNumber ? `sessao-${entry.sessionNumber}` : 'diario-sessao'),
    'diario-sessao'
  );
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${baseName}.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export type JournalTextTarget =
  | 'summary'
  | 'highlights'
  | 'npcs'
  | 'locations'
  | 'loot'
  | 'nextSteps';

export const NEW_JOURNAL_ENTRY_ID = '__new__';

export const JOURNAL_TARGET_LABELS: Record<JournalTextTarget, string> = {
  summary: 'Resumo da sessão',
  highlights: 'Acontecimentos e pistas',
  npcs: 'NPCs encontrados',
  locations: 'Locais visitados',
  loot: 'Recompensas / Loot',
  nextSteps: 'Próxima sessão',
};

export function appendTextToJournalEntry(
  entry: SessionJournalEntry,
  text: string,
  senderName: string,
  target: JournalTextTarget
): SessionJournalEntry {
  const cleaned = text.trim();
  if (!cleaned) return entry;
  const now = Date.now();
  const stamp = new Date().toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const tag = senderName ? `${senderName} · ${stamp}` : stamp;

  if (target === 'npcs' || target === 'locations') {
    const colonIdx = cleaned.indexOf(':');
    const name =
      colonIdx > 0 && colonIdx <= 60
        ? cleaned.slice(0, colonIdx).trim()
        : cleaned.slice(0, 80);
    const noteBody =
      colonIdx > 0 && colonIdx <= 60
        ? cleaned.slice(colonIdx + 1).trim()
        : senderName
        ? `Via ${senderName}`
        : '';
    const mention: JournalMention = {
      id: makeId('m'),
      name: name.slice(0, 120),
      note: noteBody.slice(0, 1000),
    };
    return {
      ...entry,
      [target]: [...entry[target], mention],
      updatedAt: now,
    };
  }

  const line = `[${tag}] ${cleaned}`;
  const prev = entry[target] || '';
  return {
    ...entry,
    [target]: prev.trim() ? `${prev.trimEnd()}\n${line}` : line,
    updatedAt: now,
  };
}

