import { ZAI_STORAGE_KEY } from '../data/constants';
import { sanitizeFilename } from './externalShare';
import type { ZaiFolder, ZaiNote, ZaiState } from '../types';

export function makeZaiId(prefix = 'z'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

const DEFAULT_STARTER_CONTENT = `Escreva pacientemente e conecte suas ideias de campanha no seu tempo.

O **Zai** segue o princípio de [[Design por Subtração]]: sem distrações, direto no texto.

## Primeiros passos

- Use \`[[Nome da Nota]]\` para criar conexões entre notas e personagens.
- Pressione \`Ctrl+K\` (ou toque em **Buscar ou criar**) para abrir ou criar uma nota instantaneamente.
- Experimente *itálico*, **negrito**, ~~tachado~~ e \`código inline\`.
- Abra o **Grafo** para visualizar como suas [[Ideias da Campanha]] se conectam.

## Lista rápida

- [ ] Registrar pistas da última sessão
- [ ] Ligar NPCs e facções com \`[[WikiLinks]]\`
- [ ] Revisar ganchos para o próximo encontro

---

> "As melhores anotações crescem devagar, linha por linha."`;

export function createDefaultZaiState(): ZaiState {
  return {
    leftOpen: true,
    rightOpen: true,
    activeNoteId: 'z_welcome',
    folders: [{ id: 'zf_notes', name: 'Notas', expanded: true }],
    notes: [
      {
        id: 'z_welcome',
        folderId: 'zf_notes',
        title: 'Bem-vindo ao Zai',
        content: DEFAULT_STARTER_CONTENT,
        updatedAt: Date.now(),
      },
    ],
  };
}

export function normalizeZaiState(raw: unknown): ZaiState {
  if (!raw || typeof raw !== 'object') {
    return createDefaultZaiState();
  }
  const src = raw as Partial<ZaiState>;

  const folders: ZaiFolder[] = Array.isArray(src.folders)
    ? src.folders
        .filter((f): f is ZaiFolder => Boolean(f && typeof f === 'object'))
        .map((f) => ({
          id: typeof f.id === 'string' && f.id.trim() ? f.id.trim() : makeZaiId('zf'),
          name: String(f.name || 'Pasta').slice(0, 80),
          expanded: f.expanded !== undefined ? Boolean(f.expanded) : true,
        }))
    : [{ id: 'zf_notes', name: 'Notas', expanded: true }];

  const folderIds = new Set(folders.map((f) => f.id));

  const notes: ZaiNote[] = Array.isArray(src.notes)
    ? src.notes
        .filter((n): n is ZaiNote => Boolean(n && typeof n === 'object'))
        .map((n) => ({
          id: typeof n.id === 'string' && n.id.trim() ? n.id.trim() : makeZaiId('zn'),
          folderId:
            typeof n.folderId === 'string' && folderIds.has(n.folderId) ? n.folderId : null,
          title: String(n.title ?? '').slice(0, 180),
          content: String(n.content ?? ''),
          updatedAt: Number(n.updatedAt) || Date.now(),
        }))
    : createDefaultZaiState().notes;

  const requestedActive =
    typeof src.activeNoteId === 'string' && notes.some((n) => n.id === src.activeNoteId)
      ? src.activeNoteId
      : notes[0]?.id ?? null;

  return {
    leftOpen: src.leftOpen !== undefined ? Boolean(src.leftOpen) : true,
    rightOpen: src.rightOpen !== undefined ? Boolean(src.rightOpen) : true,
    activeNoteId: requestedActive,
    folders,
    notes,
  };
}

export function loadZaiState(): ZaiState {
  try {
    const raw = localStorage.getItem(ZAI_STORAGE_KEY);
    if (!raw) return createDefaultZaiState();
    return normalizeZaiState(JSON.parse(raw));
  } catch {
    return createDefaultZaiState();
  }
}

export function saveZaiState(state: ZaiState): boolean {
  try {
    localStorage.setItem(ZAI_STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function findZaiNoteByTitle(notes: ZaiNote[], title: string): ZaiNote | null {
  const lower = title.trim().toLowerCase();
  if (!lower) return null;
  return notes.find((n) => n.title.trim().toLowerCase() === lower) ?? null;
}

export function extractZaiWikiLinks(content: string): string[] {
  const found: string[] = [];
  const regex = /\[\[([^\]]+)\]\]/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(content || '')) !== null) {
    const name = match[1].trim();
    if (name && !found.some((item) => item.toLowerCase() === name.toLowerCase())) {
      found.push(name);
    }
  }
  return found;
}

/**
 * Validates external URLs strictly to http: or https: so no javascript:/data:/vbscript:
 * links can ever be rendered or clicked.
 */
export function sanitizeExternalHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

export type ZaiInlineToken =
  | { type: 'text'; value: string }
  | { type: 'code'; value: string }
  | { type: 'wikilink'; target: string }
  | { type: 'extlink'; label: string; url: string }
  | { type: 'bold'; children: ZaiInlineToken[] }
  | { type: 'italic'; children: ZaiInlineToken[] }
  | { type: 'strike'; children: ZaiInlineToken[] };

function parseEmphTokens(segment: string): ZaiInlineToken[] {
  if (!segment) return [];
  const tokens: ZaiInlineToken[] = [];
  const regex = /\*\*([^*]+)\*\*|~~([^~]+)~~|\*([^*]+)\*/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(segment)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: segment.slice(lastIndex, match.index) });
    }
    if (match[1] !== undefined) {
      tokens.push({ type: 'bold', children: parseEmphTokens(match[1]) });
    } else if (match[2] !== undefined) {
      tokens.push({ type: 'strike', children: parseEmphTokens(match[2]) });
    } else if (match[3] !== undefined) {
      tokens.push({ type: 'italic', children: parseEmphTokens(match[3]) });
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < segment.length) {
    tokens.push({ type: 'text', value: segment.slice(lastIndex) });
  }
  return tokens;
}

/**
 * Pure React-safe inline Markdown tokenizer. Never produces HTML strings or uses innerHTML.
 */
export function tokenizeZaiInline(line: string): ZaiInlineToken[] {
  if (!line) return [];
  const tokens: ZaiInlineToken[] = [];
  // Precedence: inline code > [[WikiLink]] > [label](https://...) > bare https://...
  const regex =
    /`([^`]+)`|\[\[([^\]]+)\]\]|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<)]+)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(...parseEmphTokens(line.slice(lastIndex, match.index)));
    }
    if (match[1] !== undefined) {
      tokens.push({ type: 'code', value: match[1] });
    } else if (match[2] !== undefined) {
      const target = match[2].trim();
      if (target) {
        tokens.push({ type: 'wikilink', target });
      } else {
        tokens.push({ type: 'text', value: match[0] });
      }
    } else if (match[3] !== undefined && match[4] !== undefined) {
      const safe = sanitizeExternalHttpUrl(match[4]);
      if (safe) {
        tokens.push({ type: 'extlink', label: match[3], url: safe });
      } else {
        tokens.push({ type: 'text', value: match[0] });
      }
    } else if (match[5] !== undefined) {
      const rawUrl = match[5].replace(/[.,;:!?]+$/, '');
      const trailing = match[5].slice(rawUrl.length);
      const safe = sanitizeExternalHttpUrl(rawUrl);
      if (safe) {
        tokens.push({ type: 'extlink', label: rawUrl, url: safe });
      } else {
        tokens.push({ type: 'text', value: rawUrl });
      }
      if (trailing) {
        tokens.push(...parseEmphTokens(trailing));
      }
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < line.length) {
    tokens.push(...parseEmphTokens(line.slice(lastIndex)));
  }
  return tokens;
}

export type ZaiCodeBlockFlag = 'normal' | 'fence-start' | 'fence-end' | 'code';

export function computeZaiCodeBlockFlags(lines: string[]): ZaiCodeBlockFlag[] {
  const flags: ZaiCodeBlockFlag[] = [];
  let inside = false;
  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      flags.push(inside ? 'fence-end' : 'fence-start');
      inside = !inside;
    } else {
      flags.push(inside ? 'code' : 'normal');
    }
  }
  return flags;
}

export function buildZaiNoteShareText(
  note: ZaiNote,
  markdown = false,
  folderName?: string | null
): string {
  const title = note.title.trim() || 'Nota sem título';
  const body = (note.content || '').trim();
  const folderTag = folderName?.trim() ? `Pasta: ${folderName.trim()}` : '';

  if (markdown) {
    const startsWithHeading = new RegExp(`^#\\s+${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`, 'i').test(body);
    const parts: string[] = [];
    if (!startsWithHeading) {
      parts.push(`# ${title}`);
    }
    if (body) {
      if (parts.length > 0) parts.push('');
      parts.push(body);
    }
    return parts.join('\n').trim();
  }

  const parts: string[] = [title];
  if (folderTag) parts.push(folderTag);
  if (body) {
    parts.push('');
    parts.push(body);
  }
  return parts.join('\n').trim();
}

export function buildZaiNoteMarkdownFile(
  note: ZaiNote,
  folderName?: string | null
): File {
  const md = buildZaiNoteShareText(note, true, folderName);
  const baseName = sanitizeFilename(note.title.trim() || 'nota-zai', 'nota-zai');
  return new File([md], `${baseName}.md`, {
    type: 'text/markdown;charset=utf-8',
  });
}

export function downloadZaiNoteMarkdown(
  note: ZaiNote,
  folderName?: string | null
): void {
  const md = buildZaiNoteShareText(note, true, folderName);
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  const baseName = sanitizeFilename(note.title.trim() || 'nota-zai', 'nota-zai');
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${baseName}.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
