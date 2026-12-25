import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Check,
  ChevronRight,
  Eye,
  FileText,
  Folder,
  FolderPlus,
  GitFork,
  PanelLeft,
  PanelRight,
  Pencil,
  Plus,
  Search,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { ZaiLogo } from './ZaiLogo';
import type { ZaiFolder, ZaiNote, ZaiState } from '../types';
import {
  computeZaiCodeBlockFlags,
  extractZaiWikiLinks,
  findZaiNoteByTitle,
  loadZaiState,
  makeZaiId,
  saveZaiState,
  tokenizeZaiInline,
  type ZaiCodeBlockFlag,
  type ZaiInlineToken,
} from '../utils/zaiStorage';

interface ZaiWorkspaceProps {
  showConnectionsByDefault: boolean;
  enableSpellcheck: boolean;
  onSwitchToClassic: () => void;
  onShareNote?: (note: ZaiNote, folderName?: string | null) => void;
  onNotify: (msg: string) => void;
}

const AUTO_PAIRS: Record<string, string> = {
  '[': ']',
  '(': ')',
  '{': '}',
  '"': '"',
  "'": "'",
  '`': '`',
  '*': '*',
  '~': '~',
};

type CursorHint = 'start' | 'end' | number;

type DialogState =
  | null
  | { kind: 'new-folder'; value: string }
  | { kind: 'rename-folder'; folderId: string; value: string }
  | { kind: 'delete-note'; note: ZaiNote }
  | { kind: 'delete-folder'; folder: ZaiFolder };

interface GraphNode {
  id: string;
  title: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

interface GraphEdge {
  source: string;
  target: string;
}

export const ZaiWorkspace: React.FC<ZaiWorkspaceProps> = ({
  showConnectionsByDefault,
  enableSpellcheck,
  onSwitchToClassic,
  onShareNote,
  onNotify,
}) => {
  const [state, setState] = useState<ZaiState>(() => {
    const initial = loadZaiState();
    return {
      ...initial,
      rightOpen: showConnectionsByDefault ? initial.rightOpen : false,
    };
  });
  const [sidebarQuery, setSidebarQuery] = useState('');
  const [activeLineIndex, setActiveLineIndex] = useState<number>(-1);
  const [cursorHint, setCursorHint] = useState<CursorHint>('end');
  const [isBulkEdit, setIsBulkEdit] = useState(false);
  const [bulkSelection, setBulkSelection] = useState<
    null | 'all' | { start: number; end: number }
  >(null);

  // Mobile slide-over drawers (< lg)
  const [mobileLeftOpen, setMobileLeftOpen] = useState(false);
  const [mobileRightOpen, setMobileRightOpen] = useState(false);

  // Modals
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [switcherQuery, setSwitcherQuery] = useState('');
  const [switcherSelectedIdx, setSwitcherSelectedIdx] = useState(0);
  const [graphOpen, setGraphOpen] = useState(false);
  const [dialog, setDialog] = useState<DialogState>(null);

  // Refs
  const saveTimerRef = useRef<number | null>(null);
  const isNavigatingLinesRef = useRef(false);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const activeLineInputRef = useRef<HTMLTextAreaElement | null>(null);
  const bulkInputRef = useRef<HTMLTextAreaElement | null>(null);
  const liveEditorRef = useRef<HTMLDivElement | null>(null);
  const lineRowRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const switcherInputRef = useRef<HTMLInputElement | null>(null);
  const dialogInputRef = useRef<HTMLInputElement | null>(null);

  // Persist state with lightweight debounce
  useEffect(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      saveZaiState(state);
      saveTimerRef.current = null;
    }, 180);
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, [state]);

  // Flush state cleanly on unmount
  const latestStateRef = useRef(state);
  latestStateRef.current = state;
  useEffect(() => {
    return () => {
      saveZaiState(latestStateRef.current);
    };
  }, []);

  const activeNote = useMemo(
    () => state.notes.find((n) => n.id === state.activeNoteId) ?? null,
    [state.activeNoteId, state.notes]
  );

  const activeFolder = useMemo(
    () =>
      activeNote?.folderId
        ? state.folders.find((f) => f.id === activeNote.folderId) ?? null
        : null,
    [activeNote, state.folders]
  );

  const existingNoteTitlesLower = useMemo(() => {
    const set = new Set<string>();
    for (const n of state.notes) {
      const t = n.title.trim().toLowerCase();
      if (t) set.add(t);
    }
    return set;
  }, [state.notes]);

  const lines = useMemo(() => (activeNote ? activeNote.content.split('\n') : []), [activeNote]);
  const codeFlags = useMemo(() => computeZaiCodeBlockFlags(lines), [lines]);

  // Connections (Backlinks, Outlinks, Headings, Meta)
  const backlinks = useMemo(() => {
    if (!activeNote) return [];
    const targetLower = activeNote.title.trim().toLowerCase();
    if (!targetLower) return [];
    return state.notes.filter((other) => {
      if (other.id === activeNote.id) return false;
      return extractZaiWikiLinks(other.content).some((l) => l.toLowerCase() === targetLower);
    });
  }, [activeNote, state.notes]);

  const outlinks = useMemo(
    () => (activeNote ? extractZaiWikiLinks(activeNote.content) : []),
    [activeNote]
  );

  const headings = useMemo(() => {
    if (!activeNote) return [];
    const list: Array<{ level: number; text: string; idx: number }> = [];
    const arr = activeNote.content.split('\n');
    const flags = computeZaiCodeBlockFlags(arr);
    arr.forEach((line, idx) => {
      if (flags[idx] !== 'normal') return;
      const m = line.match(/^(#{1,3})\s+(.+)$/);
      if (m) list.push({ level: m[1].length, text: m[2].trim(), idx });
    });
    return list;
  }, [activeNote]);

  const metaStats = useMemo(() => {
    const content = activeNote?.content || '';
    const words = content.trim() ? content.trim().split(/\s+/).length : 0;
    return { words, chars: content.length };
  }, [activeNote]);

  const updateActiveNote = useCallback(
    (updater: (note: ZaiNote) => Partial<ZaiNote>) => {
      setState((prev) => {
        if (!prev.activeNoteId) return prev;
        const now = Date.now();
        return {
          ...prev,
          notes: prev.notes.map((n) =>
            n.id === prev.activeNoteId ? { ...n, ...updater(n), updatedAt: now } : n
          ),
        };
      });
    },
    []
  );

  const openNote = useCallback((id: string) => {
    setIsBulkEdit(false);
    setBulkSelection(null);
    setActiveLineIndex(-1);
    setMobileLeftOpen(false);
    setState((prev) => (prev.notes.some((n) => n.id === id) ? { ...prev, activeNoteId: id } : prev));
  }, []);

  const createNote = useCallback(
    (title = 'Nova nota', folderId: string | null = null, focusTitle = false) => {
      const id = makeZaiId('zn');
      setState((prev) => {
        const defaultFolder = folderId ?? prev.folders[0]?.id ?? null;
        const fresh: ZaiNote = {
          id,
          folderId: defaultFolder,
          title,
          content: '',
          updatedAt: Date.now(),
        };
        return {
          ...prev,
          activeNoteId: id,
          notes: [fresh, ...prev.notes],
        };
      });
      setIsBulkEdit(false);
      setBulkSelection(null);
      setActiveLineIndex(-1);
      setMobileLeftOpen(false);
      if (focusTitle) {
        window.setTimeout(() => {
          titleInputRef.current?.focus();
          titleInputRef.current?.select();
        }, 20);
      }
      return id;
    },
    []
  );

  const openOrCreateNoteByTitle = useCallback(
    (title: string) => {
      const clean = title.trim();
      if (!clean) return;
      const existing = findZaiNoteByTitle(latestStateRef.current.notes, clean);
      if (existing) {
        openNote(existing.id);
      } else {
        createNote(clean, null, false);
        onNotify(`Nota "${clean}" criada.`);
      }
    },
    [createNote, onNotify, openNote]
  );

  const focusLine = useCallback((idx: number, hint: CursorHint = 'end') => {
    const currentLines = latestStateRef.current.notes
      .find((n) => n.id === latestStateRef.current.activeNoteId)
      ?.content.split('\n') ?? [''];
    const clamped = Math.max(0, Math.min(idx, Math.max(0, currentLines.length - 1)));
    isNavigatingLinesRef.current = true;
    setIsBulkEdit(false);
    setBulkSelection(null);
    setCursorHint(hint);
    setActiveLineIndex(clamped);
    window.setTimeout(() => {
      isNavigatingLinesRef.current = false;
    }, 60);
  }, []);

  // Auto-size & position caret cleanly when active line textarea mounts/changes
  useLayoutEffect(() => {
    const el = activeLineInputRef.current;
    if (!el || activeLineIndex < 0 || isBulkEdit) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
    el.focus();
    const len = el.value.length;
    if (cursorHint === 'end') {
      el.setSelectionRange(len, len);
    } else if (cursorHint === 'start') {
      el.setSelectionRange(0, 0);
    } else {
      const clamped = Math.max(0, Math.min(cursorHint, len));
      el.setSelectionRange(clamped, clamped);
    }
  }, [activeLineIndex, cursorHint, isBulkEdit]);

  // Auto-size & apply selection when bulk textarea mounts
  useLayoutEffect(() => {
    const el = bulkInputRef.current;
    if (!el || !isBulkEdit) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(el.scrollHeight, 320)}px`;
    el.focus();
    if (bulkSelection === 'all') {
      el.select();
    } else if (bulkSelection) {
      el.setSelectionRange(bulkSelection.start, bulkSelection.end);
    }
  }, [bulkSelection, isBulkEdit]);

  // Keep active line textarea auto-sized as its value wraps
  useEffect(() => {
    const el = activeLineInputRef.current;
    if (!el || activeLineIndex < 0 || isBulkEdit) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [activeLineIndex, activeNote?.content, isBulkEdit]);

  useEffect(() => {
    if (switcherOpen) {
      setSwitcherSelectedIdx(0);
      window.setTimeout(() => switcherInputRef.current?.focus(), 20);
    }
  }, [switcherOpen]);

  useEffect(() => {
    if (dialog && (dialog.kind === 'new-folder' || dialog.kind === 'rename-folder')) {
      window.setTimeout(() => {
        dialogInputRef.current?.focus();
        dialogInputRef.current?.select();
      }, 20);
    }
  }, [dialog]);

  // Global keyboard shortcuts (Ctrl+K, Escape, Ctrl+A on selected Live Preview text)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSwitcherQuery('');
        setSwitcherOpen(true);
        return;
      }

      if (e.key === 'Escape') {
        if (switcherOpen) {
          setSwitcherOpen(false);
          return;
        }
        if (graphOpen) {
          setGraphOpen(false);
          return;
        }
        if (dialog) {
          setDialog(null);
          return;
        }
        if (mobileLeftOpen) {
          setMobileLeftOpen(false);
          return;
        }
        if (mobileRightOpen) {
          setMobileRightOpen(false);
          return;
        }
      }

      const activeEl = document.activeElement as HTMLElement | null;
      const isInputFocused =
        activeEl &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          activeEl.tagName === 'SELECT' ||
          activeEl.isContentEditable);

      if (isInputFocused || switcherOpen || graphOpen || dialog || !activeNote) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setBulkSelection('all');
        setIsBulkEdit(true);
        setActiveLineIndex(-1);
        return;
      }

      // Mouse selection across Live Preview lines -> enter Bulk Edit preserving range
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed && sel.rangeCount > 0 && liveEditorRef.current) {
        const range = sel.getRangeAt(0);
        if (liveEditorRef.current.contains(range.commonAncestorContainer)) {
          const isDelete = e.key === 'Backspace' || e.key === 'Delete';
          const isPair = Boolean(AUTO_PAIRS[e.key]);
          const isChar = e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey;
          if (isDelete || isPair || isChar) {
            const selectedText = sel.toString();
            const full = activeNote.content || '';
            const idx = full.indexOf(selectedText);
            if (idx !== -1) {
              e.preventDefault();
              sel.removeAllRanges();
              let nextContent = full;
              let nextStart = idx;
              let nextEnd = idx;
              if (isDelete) {
                nextContent = full.slice(0, idx) + full.slice(idx + selectedText.length);
              } else if (isPair) {
                const close = AUTO_PAIRS[e.key];
                nextContent =
                  full.slice(0, idx) +
                  e.key +
                  selectedText +
                  close +
                  full.slice(idx + selectedText.length);
                nextStart = idx + 1;
                nextEnd = idx + 1 + selectedText.length;
              } else if (isChar) {
                nextContent =
                  full.slice(0, idx) + e.key + full.slice(idx + selectedText.length);
                nextStart = idx + 1;
                nextEnd = idx + 1;
              }
              updateActiveNote(() => ({ content: nextContent }));
              setBulkSelection({ start: nextStart, end: nextEnd });
              setIsBulkEdit(true);
              setActiveLineIndex(-1);
            }
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeNote,
    dialog,
    graphOpen,
    mobileLeftOpen,
    mobileRightOpen,
    switcherOpen,
    updateActiveNote,
  ]);

  const handleAutoPair = (
    e: React.KeyboardEvent<HTMLTextAreaElement>,
    applyNewValue: (nextVal: string, selStart: number, selEnd: number) => void
  ): boolean => {
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    const textarea = e.currentTarget;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const val = textarea.value;
    const hasSelection = start !== end;

    if (AUTO_PAIRS[e.key]) {
      const close = AUTO_PAIRS[e.key];
      if (hasSelection) {
        e.preventDefault();
        const selected = val.slice(start, end);
        const nextVal = val.slice(0, start) + e.key + selected + close + val.slice(end);
        applyNewValue(nextVal, start + 1, end + 1);
        return true;
      }
      if (e.key === close && val[start] === close) {
        return false;
      }
      e.preventDefault();
      const nextVal = val.slice(0, start) + e.key + close + val.slice(end);
      applyNewValue(nextVal, start + 1, start + 1);
      return true;
    }

    if (e.key === 'Backspace' && !hasSelection && start > 0) {
      const prevChar = val[start - 1];
      const nextChar = val[start];
      if (AUTO_PAIRS[prevChar] && AUTO_PAIRS[prevChar] === nextChar) {
        e.preventDefault();
        const nextVal = val.slice(0, start - 1) + val.slice(start + 1);
        applyNewValue(nextVal, start - 1, start - 1);
        return true;
      }
    }

    return false;
  };

  const handleLineKeyDown = (
    e: React.KeyboardEvent<HTMLTextAreaElement>,
    idx: number
  ) => {
    if (!activeNote) return;
    const textarea = e.currentTarget;

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      setBulkSelection('all');
      setIsBulkEdit(true);
      setActiveLineIndex(-1);
      return;
    }

    if (
      handleAutoPair(e, (nextLineVal, s, en) => {
        const arr = activeNote.content.split('\n');
        arr[idx] = nextLineVal;
        updateActiveNote(() => ({ content: arr.join('\n') }));
        window.requestAnimationFrame(() => {
          if (activeLineInputRef.current) {
            activeLineInputRef.current.setSelectionRange(s, en);
          }
        });
      })
    ) {
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const nextLine = textarea.value.slice(0, start) + '  ' + textarea.value.slice(end);
      const arr = activeNote.content.split('\n');
      arr[idx] = nextLine;
      updateActiveNote(() => ({ content: arr.join('\n') }));
      window.requestAnimationFrame(() => {
        if (activeLineInputRef.current) {
          activeLineInputRef.current.setSelectionRange(start + 2, start + 2);
        }
      });
      return;
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const arr = activeNote.content.split('\n');
      const line = textarea.value;
      const pos = textarea.selectionStart;
      const before = line.slice(0, pos);
      const after = line.slice(pos);

      if (/^\s*-\s+\[[ xX]\]\s*$/.test(line) || /^\s*[-*]\s*$/.test(line)) {
        arr[idx] = '';
        updateActiveNote(() => ({ content: arr.join('\n') }));
        setCursorHint('start');
        return;
      }

      let nextPrefix = '';
      const checkMatch = before.match(/^(\s*-\s+)\[[ xX]\]\s/);
      const bulletMatch = before.match(/^(\s*[-*]\s+)/);
      if (checkMatch) nextPrefix = `${checkMatch[1]}[ ] `;
      else if (bulletMatch) nextPrefix = bulletMatch[1];

      arr[idx] = before;
      arr.splice(idx + 1, 0, nextPrefix + after);
      updateActiveNote(() => ({ content: arr.join('\n') }));
      isNavigatingLinesRef.current = true;
      setCursorHint(nextPrefix.length);
      setActiveLineIndex(idx + 1);
      window.setTimeout(() => {
        isNavigatingLinesRef.current = false;
      }, 60);
      return;
    }

    if (
      e.key === 'Backspace' &&
      textarea.selectionStart === 0 &&
      textarea.selectionEnd === 0 &&
      idx > 0
    ) {
      e.preventDefault();
      const arr = activeNote.content.split('\n');
      const prevLen = arr[idx - 1].length;
      arr[idx - 1] = arr[idx - 1] + arr[idx];
      arr.splice(idx, 1);
      updateActiveNote(() => ({ content: arr.join('\n') }));
      isNavigatingLinesRef.current = true;
      setCursorHint(prevLen);
      setActiveLineIndex(idx - 1);
      window.setTimeout(() => {
        isNavigatingLinesRef.current = false;
      }, 60);
      return;
    }

    if (e.key === 'ArrowUp' && idx > 0) {
      e.preventDefault();
      focusLine(idx - 1, textarea.selectionStart);
      return;
    }

    if (e.key === 'ArrowDown' && idx < lines.length - 1) {
      e.preventDefault();
      focusLine(idx + 1, textarea.selectionStart);
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      setActiveLineIndex(-1);
    }
  };

  const toggleChecklistLine = (idx: number) => {
    if (!activeNote) return;
    const arr = activeNote.content.split('\n');
    const line = arr[idx];
    if (!line) return;
    if (/^(\s*)-\s+\[ \]/.test(line)) {
      arr[idx] = line.replace(/^(\s*)-\s+\[ \]/, '$1- [x]');
    } else if (/^(\s*)-\s+\[[xX]\]/.test(line)) {
      arr[idx] = line.replace(/^(\s*)-\s+\[[xX]\]/, '$1- [ ]');
    } else {
      return;
    }
    updateActiveNote(() => ({ content: arr.join('\n') }));
  };

  const renderInlineTokens = (tokens: ZaiInlineToken[], keyPrefix = 't'): React.ReactNode =>
    tokens.map((tok, i) => {
      const key = `${keyPrefix}_${i}`;
      switch (tok.type) {
        case 'text':
          return <React.Fragment key={key}>{tok.value}</React.Fragment>;
        case 'code':
          return (
            <code
              key={key}
              className="font-mono-num rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[0.86em] text-[var(--text-primary)]"
            >
              {tok.value}
            </code>
          );
        case 'bold':
          return (
            <strong key={key} className="font-semibold text-[var(--text-primary)]">
              {renderInlineTokens(tok.children, key)}
            </strong>
          );
        case 'italic':
          return (
            <em key={key} className="italic">
              {renderInlineTokens(tok.children, key)}
            </em>
          );
        case 'strike':
          return (
            <del key={key} className="line-through text-[var(--text-muted)]">
              {renderInlineTokens(tok.children, key)}
            </del>
          );
        case 'wikilink': {
          const exists = existingNoteTitlesLower.has(tok.target.toLowerCase());
          return (
            <button
              key={key}
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                openOrCreateNoteByTitle(tok.target);
              }}
              className={`inline rounded px-1.5 py-0.5 font-medium transition-colors bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] ${
                exists
                  ? 'text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] italic'
              }`}
            >
              {tok.target}
            </button>
          );
        }
        case 'extlink':
          return (
            <a
              key={key}
              href={tok.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="underline decoration-[var(--text-muted)] underline-offset-4 hover:decoration-[var(--text-primary)] text-[var(--text-primary)] transition-colors"
            >
              {tok.label}
            </a>
          );
      }
    });

  const renderLineView = (
    lineText: string,
    idx: number,
    flag: ZaiCodeBlockFlag
  ): React.ReactNode => {
    if (flag === 'fence-start') {
      const lang = lineText.trim().slice(3).trim();
      return (
        <div className="font-mono-num rounded-t-md bg-[var(--bg-subtle)] px-3.5 py-1 text-[11px] text-[var(--text-muted)]">
          {lang || '\u00a0'}
        </div>
      );
    }
    if (flag === 'fence-end') {
      return (
        <div className="font-mono-num rounded-b-md bg-[var(--bg-subtle)] px-3.5 py-0.5 text-[11px] text-[var(--text-muted)]">
          {'\u00a0'}
        </div>
      );
    }
    if (flag === 'code') {
      return (
        <div className="font-mono-num bg-[var(--bg-subtle)] px-3.5 py-0.5 text-[0.86em] leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap break-words">
          {lineText || ' '}
        </div>
      );
    }
    if (lineText.trim() === '') {
      return <div className="min-h-[1.75rem]">{'\u00a0'}</div>;
    }
    if (/^---+$/.test(lineText.trim())) {
      return (
        <div className="py-3">
          <div className="h-px w-full bg-[var(--divider)]" />
        </div>
      );
    }

    const hMatch = lineText.match(/^(#{1,3})\s+(.*)$/);
    if (hMatch) {
      const level = hMatch[1].length;
      const cls =
        level === 1
          ? 'text-[1.6rem] font-semibold tracking-tight leading-tight pt-3 pb-1'
          : level === 2
          ? 'text-[1.25rem] font-semibold tracking-tight leading-snug pt-4 pb-0.5'
          : 'text-[1.06rem] font-semibold leading-snug pt-3 pb-0.5';
      return (
        <div className={`${cls} text-[var(--text-primary)] whitespace-pre-wrap break-words`}>
          {renderInlineTokens(tokenizeZaiInline(hMatch[2]), `h_${idx}`)}
        </div>
      );
    }

    if (lineText.startsWith('> ')) {
      return (
        <div className="rounded-md bg-[var(--bg-subtle)] px-3.5 py-2 italic text-[var(--text-secondary)] whitespace-pre-wrap break-words">
          {renderInlineTokens(tokenizeZaiInline(lineText.slice(2)), `q_${idx}`)}
        </div>
      );
    }

    const checkMatch = lineText.match(/^(\s*)-\s+\[([ xX])\]\s?(.*)$/);
    if (checkMatch) {
      const checked = checkMatch[2].toLowerCase() === 'x';
      return (
        <div className="flex items-start gap-2.5 pl-1">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              toggleChecklistLine(idx);
            }}
            aria-label={checked ? 'Desmarcar tarefa' : 'Marcar tarefa'}
            className={`mt-1.5 flex h-4 w-4 shrink-0 items-center justify-center rounded transition-colors ${
              checked
                ? 'bg-[var(--text-secondary)] text-[var(--bg-canvas)]'
                : 'bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)]'
            }`}
          >
            {checked && <Check className="h-2.5 w-2.5" strokeWidth={3} />}
          </button>
          <span
            className={`min-w-0 flex-1 whitespace-pre-wrap break-words ${
              checked ? 'line-through text-[var(--text-muted)]' : 'text-[var(--text-primary)]'
            }`}
          >
            {checkMatch[3]
              ? renderInlineTokens(tokenizeZaiInline(checkMatch[3]), `c_${idx}`)
              : '\u00a0'}
          </span>
        </div>
      );
    }

    const bulletMatch = lineText.match(/^(\s*)[-*]\s+(.*)$/);
    if (bulletMatch) {
      return (
        <div className="flex items-start gap-2.5 pl-1.5">
          <span className="mt-[0.72rem] h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--text-secondary)]" />
          <span className="min-w-0 flex-1 whitespace-pre-wrap break-words text-[var(--text-primary)]">
            {renderInlineTokens(tokenizeZaiInline(bulletMatch[2]), `b_${idx}`)}
          </span>
        </div>
      );
    }

    return (
      <div className="min-h-[1.75rem] whitespace-pre-wrap break-words text-[var(--text-primary)]">
        {renderInlineTokens(tokenizeZaiInline(lineText), `p_${idx}`)}
      </div>
    );
  };

  // Filtered notes for sidebar tree & Quick Switcher
  const filterLower = sidebarQuery.trim().toLowerCase();
  const looseNotes = useMemo(
    () =>
      state.notes.filter(
        (n) =>
          !n.folderId &&
          (!filterLower ||
            n.title.toLowerCase().includes(filterLower) ||
            n.content.toLowerCase().includes(filterLower))
      ),
    [filterLower, state.notes]
  );

  const switcherTrimmed = switcherQuery.trim();
  const switcherMatches = useMemo(() => {
    const q = switcherTrimmed.toLowerCase();
    return state.notes.filter(
      (n) => !q || n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q)
    );
  }, [state.notes, switcherTrimmed]);
  const showCreateInSwitcher =
    Boolean(switcherTrimmed) && !findZaiNoteByTitle(state.notes, switcherTrimmed);

  const handleConfirmDialog = () => {
    if (!dialog) return;
    if (dialog.kind === 'new-folder') {
      const name = dialog.value.trim();
      if (name) {
        setState((prev) => ({
          ...prev,
          folders: [...prev.folders, { id: makeZaiId('zf'), name, expanded: true }],
        }));
      }
    } else if (dialog.kind === 'rename-folder') {
      const name = dialog.value.trim();
      if (name) {
        setState((prev) => ({
          ...prev,
          folders: prev.folders.map((f) =>
            f.id === dialog.folderId ? { ...f, name } : f
          ),
        }));
      }
    } else if (dialog.kind === 'delete-note') {
      setState((prev) => {
        const remaining = prev.notes.filter((n) => n.id !== dialog.note.id);
        const nextActive =
          prev.activeNoteId === dialog.note.id ? remaining[0]?.id ?? null : prev.activeNoteId;
        return { ...prev, notes: remaining, activeNoteId: nextActive };
      });
      setActiveLineIndex(-1);
      setIsBulkEdit(false);
    } else if (dialog.kind === 'delete-folder') {
      setState((prev) => ({
        ...prev,
        folders: prev.folders.filter((f) => f.id !== dialog.folder.id),
        notes: prev.notes.map((n) =>
          n.folderId === dialog.folder.id ? { ...n, folderId: null } : n
        ),
      }));
    }
    setDialog(null);
  };

  const handleLeftToggle = () => {
    if (window.innerWidth < 1024) {
      setMobileLeftOpen((v) => !v);
      setMobileRightOpen(false);
    } else {
      setState((prev) => ({ ...prev, leftOpen: !prev.leftOpen }));
    }
  };

  const handleRightToggle = () => {
    if (window.innerWidth < 1024) {
      setMobileRightOpen((v) => !v);
      setMobileLeftOpen(false);
    } else {
      setState((prev) => ({ ...prev, rightOpen: !prev.rightOpen }));
    }
  };

  const explorerBody = (
    <div className="flex h-full flex-col select-none">
      <div className="flex h-12 shrink-0 items-center justify-between px-3.5">
        <div className="flex items-center gap-2 min-w-0">
          <ZaiLogo className="h-[22px] w-[22px] shrink-0 text-[var(--text-primary)]" />
          <span className="text-sm font-semibold tracking-tight text-[var(--text-primary)]">
            Zai
          </span>
          <span className="rounded bg-[var(--accent)] px-1.5 py-0.5 text-[9px] font-bold uppercase leading-none tracking-wider text-[var(--accent-fg)]">
            BETA
          </span>
        </div>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => createNote('Nova nota', null, true)}
            title="Nova nota"
            aria-label="Nova nota"
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setDialog({ kind: 'new-folder', value: 'Nova pasta' })}
            title="Nova pasta"
            aria-label="Nova pasta"
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
          >
            <FolderPlus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setMobileLeftOpen(false)}
            aria-label="Fechar explorador"
            className="lg:hidden rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="px-3 pb-2.5 shrink-0">
        <div className="relative flex items-center">
          <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[var(--text-muted)]" />
          <input
            type="search"
            value={sidebarQuery}
            onChange={(e) => setSidebarQuery(e.target.value)}
            placeholder="Filtrar notas..."
            className="w-full rounded-lg bg-[var(--bg-subtle)] py-1.5 pl-8 pr-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-2 pb-4 space-y-0.5 text-[13px]">
        {state.folders.map((folder) => {
          const folderNotes = state.notes.filter(
            (n) =>
              n.folderId === folder.id &&
              (!filterLower ||
                n.title.toLowerCase().includes(filterLower) ||
                n.content.toLowerCase().includes(filterLower))
          );
          if (filterLower && folderNotes.length === 0) return null;

          return (
            <div key={folder.id}>
              <div
                onClick={() =>
                  setState((prev) => ({
                    ...prev,
                    folders: prev.folders.map((f) =>
                      f.id === folder.id ? { ...f, expanded: !f.expanded } : f
                    ),
                  }))
                }
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setState((prev) => ({
                      ...prev,
                      folders: prev.folders.map((f) =>
                        f.id === folder.id ? { ...f, expanded: !f.expanded } : f
                      ),
                    }));
                  }
                }}
                className="group flex items-center justify-between rounded-lg px-2 py-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
              >
                <div className="flex min-w-0 flex-1 items-center gap-1.5">
                  <ChevronRight
                    className={`h-3.5 w-3.5 shrink-0 transition-transform ${
                      folder.expanded || filterLower ? 'rotate-90' : ''
                    }`}
                  />
                  <span className="truncate text-xs font-medium">{folder.name}</span>
                </div>
                <div className="flex items-center gap-0.5 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      createNote('Nova nota', folder.id, true);
                    }}
                    title="Nova nota nesta pasta"
                    aria-label="Nova nota nesta pasta"
                    className="rounded p-1 hover:bg-[var(--bg-subtle-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setDialog({
                        kind: 'rename-folder',
                        folderId: folder.id,
                        value: folder.name,
                      });
                    }}
                    title="Renomear pasta"
                    aria-label="Renomear pasta"
                    className="rounded p-1 hover:bg-[var(--bg-subtle-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                  {state.folders.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDialog({ kind: 'delete-folder', folder });
                      }}
                      title="Excluir pasta"
                      aria-label="Excluir pasta"
                      className="rounded p-1 hover:bg-[var(--danger-bg)] text-[var(--text-secondary)] hover:text-[var(--danger)]"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>

              {(folder.expanded || filterLower) && (
                <div className="mt-0.5 space-y-0.5 pl-3">
                  {folderNotes.map((note) => {
                    const isActive = note.id === state.activeNoteId;
                    return (
                      <div
                        key={note.id}
                        onClick={() => openNote(note.id)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            openNote(note.id);
                          }
                        }}
                        className={`group flex items-center justify-between rounded-lg px-2 py-1.5 transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-[var(--bg-subtle-hover)] text-[var(--text-primary)] font-medium'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                        }`}
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                          <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                          <span className="truncate">{note.title || 'Sem título'}</span>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDialog({ kind: 'delete-note', note });
                          }}
                          title="Excluir nota"
                          aria-label="Excluir nota"
                          className={`rounded p-1 text-[var(--text-muted)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger)] transition-opacity ${
                            isActive
                              ? 'opacity-100'
                              : 'opacity-100 lg:opacity-0 lg:group-hover:opacity-100'
                          }`}
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        {looseNotes.map((note) => {
          const isActive = note.id === state.activeNoteId;
          return (
            <div
              key={note.id}
              onClick={() => openNote(note.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  openNote(note.id);
                }
              }}
              className={`group flex items-center justify-between rounded-lg px-2 py-1.5 transition-colors cursor-pointer ${
                isActive
                  ? 'bg-[var(--bg-subtle-hover)] text-[var(--text-primary)] font-medium'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                <span className="truncate">{note.title || 'Sem título'}</span>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setDialog({ kind: 'delete-note', note });
                }}
                title="Excluir nota"
                aria-label="Excluir nota"
                className={`rounded p-1 text-[var(--text-muted)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger)] transition-opacity ${
                  isActive
                    ? 'opacity-100'
                    : 'opacity-100 lg:opacity-0 lg:group-hover:opacity-100'
                }`}
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          );
        })}
      </div>

      <div className="shrink-0 border-t border-[var(--divider)] p-2.5">
        <button
          type="button"
          onClick={() => {
            setMobileLeftOpen(false);
            setSwitcherQuery('');
            setSwitcherOpen(true);
          }}
          className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
        >
          <span className="flex items-center gap-1.5">
            <Search className="h-3.5 w-3.5" />
            Buscar ou criar
          </span>
          <span className="font-mono-num text-[10px] text-[var(--text-muted)]">Ctrl K</span>
        </button>
      </div>
    </div>
  );

  const connectionsBody = (
    <div className="flex h-full flex-col select-none">
      <div className="flex h-12 shrink-0 items-center justify-between px-4">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          Conexões
        </span>
        <button
          type="button"
          onClick={() => setMobileRightOpen(false)}
          aria-label="Fechar conexões"
          className="lg:hidden rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 pb-6 space-y-5">
        {/* Backlinks */}
        <div>
          <h3 className="mb-1.5 px-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Mencionado em
          </h3>
          {backlinks.length === 0 ? (
            <p className="px-1 text-xs text-[var(--text-muted)]">Nenhuma menção ainda.</p>
          ) : (
            <div className="space-y-0.5 text-[13px]">
              {backlinks.map((bl) => (
                <button
                  key={bl.id}
                  type="button"
                  onClick={() => {
                    openNote(bl.id);
                    setMobileRightOpen(false);
                  }}
                  className="w-full truncate rounded-lg px-2 py-1.5 text-left text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
                >
                  {bl.title || 'Sem título'}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Outlinks */}
        <div>
          <h3 className="mb-1.5 px-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Links nesta nota
          </h3>
          {outlinks.length === 0 ? (
            <p className="px-1 text-xs text-[var(--text-muted)]">Nenhum link nesta nota.</p>
          ) : (
            <div className="space-y-0.5 text-[13px]">
              {outlinks.map((name) => {
                const exists = existingNoteTitlesLower.has(name.toLowerCase());
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => {
                      openOrCreateNoteByTitle(name);
                      setMobileRightOpen(false);
                    }}
                    className={`w-full truncate rounded-lg px-2 py-1.5 text-left hover:bg-[var(--bg-subtle)] transition-colors ${
                      exists
                        ? 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        : 'text-[var(--text-muted)] italic'
                    }`}
                  >
                    {name}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Outline */}
        <div>
          <h3 className="mb-1.5 px-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Estrutura
          </h3>
          {headings.length === 0 ? (
            <p className="px-1 text-xs text-[var(--text-muted)]">Sem subtítulos.</p>
          ) : (
            <div className="space-y-0.5 text-[13px]">
              {headings.map((h) => (
                <button
                  key={`${h.idx}_${h.text}`}
                  type="button"
                  onClick={() => {
                    setMobileRightOpen(false);
                    const row = lineRowRefs.current.get(h.idx);
                    if (row) {
                      row.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }
                  }}
                  style={{ paddingLeft: `${(h.level - 1) * 10 + 8}px` }}
                  className="w-full truncate rounded-lg py-1 pr-2 text-left text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
                >
                  {h.text}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Folder assignment & Meta */}
        {activeNote && (
          <div className="space-y-3 border-t border-[var(--divider)] pt-4">
            <div>
              <label className="mb-1 flex items-center gap-1.5 px-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                <Folder className="h-3 w-3" />
                Pasta
              </label>
              <select
                value={activeNote.folderId ?? ''}
                onChange={(e) => {
                  const val = e.target.value || null;
                  updateActiveNote(() => ({ folderId: val }));
                }}
                className="w-full rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
              >
                <option value="">Sem pasta</option>
                {state.folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="px-1 font-mono-num text-[11px] text-[var(--text-muted)]">
              {metaStats.words} palavras · {metaStats.chars} caracteres
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="mx-auto max-w-6xl space-y-4 pb-6">
      {/* Top Diário Mode Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
              Diário
            </h1>
            <span className="rounded bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-bold uppercase leading-none tracking-wider text-[var(--accent-fg)]">
              Zai Beta
            </span>
          </div>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Notas conectadas em Markdown com Live Preview, WikiLinks e grafo.
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-[var(--bg-surface)] p-1">
          <button
            type="button"
            onClick={onSwitchToClassic}
            className="rounded-lg px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors whitespace-nowrap"
          >
            Sessões
          </button>
          <button
            type="button"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] shadow-sm whitespace-nowrap"
          >
            <ZaiLogo className="h-3.5 w-3.5 shrink-0" />
            <span>Zai · Beta</span>
          </button>
        </div>
      </div>

      {/* Zai Split Shell */}
      <div className="relative flex h-[calc(100dvh-13rem)] md:h-[calc(100dvh-10.5rem)] min-h-[480px] w-full overflow-hidden rounded-2xl bg-[var(--bg-surface)]">
        {/* Desktop Left Explorer */}
        <aside
          className={`hidden lg:flex flex-col shrink-0 border-r border-[var(--divider)] bg-[var(--bg-surface)] transition-all duration-200 overflow-hidden ${
            state.leftOpen ? 'w-60 opacity-100' : 'w-0 opacity-0 border-r-0'
          }`}
        >
          <div className="w-60 h-full">{explorerBody}</div>
        </aside>

        {/* Center Editor */}
        <div className="flex min-w-0 flex-1 flex-col bg-[var(--bg-canvas)]/45">
          {/* Workspace Header */}
          <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-[var(--divider)] px-3 select-none">
            <div className="flex min-w-0 flex-1 items-center gap-1.5">
              <button
                type="button"
                onClick={handleLeftToggle}
                title="Alternar barra lateral"
                aria-label="Alternar barra lateral"
                className="rounded-lg p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
              >
                <PanelLeft className="h-4 w-4" />
              </button>
              <span className="truncate text-xs text-[var(--text-muted)]">
                {activeNote
                  ? activeFolder
                    ? `${activeFolder.name} / ${activeNote.title || 'Sem título'}`
                    : activeNote.title || 'Sem título'
                  : 'Nenhuma nota selecionada'}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              {activeNote && onShareNote && (
                <button
                  type="button"
                  onClick={() => onShareNote(activeNote, activeFolder?.name ?? null)}
                  title="Compartilhar nota (.md ou no Yuki)"
                  aria-label="Compartilhar nota"
                  className="rounded-lg p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
                >
                  <Share2 className="h-4 w-4" />
                </button>
              )}

              {activeNote && (
                <button
                  type="button"
                  onClick={() => {
                    if (isBulkEdit) {
                      setIsBulkEdit(false);
                      setBulkSelection(null);
                      setActiveLineIndex(-1);
                    } else {
                      setBulkSelection(null);
                      setIsBulkEdit(true);
                      setActiveLineIndex(-1);
                    }
                  }}
                  title={isBulkEdit ? 'Voltar ao Live Preview' : 'Editar texto completo'}
                  aria-label={isBulkEdit ? 'Voltar ao Live Preview' : 'Editar texto completo'}
                  className={`rounded-lg p-2 transition-colors ${
                    isBulkEdit
                      ? 'bg-[var(--bg-subtle-hover)] text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Eye className="h-4 w-4" />
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setSwitcherQuery('');
                  setSwitcherOpen(true);
                }}
                title="Buscar ou criar nota (Ctrl+K)"
                aria-label="Buscar ou criar nota"
                className="rounded-lg p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
              >
                <Search className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => setGraphOpen(true)}
                title="Grafo de conhecimento"
                aria-label="Grafo de conhecimento"
                className="rounded-lg p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
              >
                <GitFork className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={handleRightToggle}
                title="Alternar painel de conexões"
                aria-label="Alternar painel de conexões"
                className="rounded-lg p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
              >
                <PanelRight className="h-4 w-4" />
              </button>
            </div>
          </header>

          {/* Note Surface */}
          {activeNote ? (
            <div className="flex-1 overflow-y-auto overscroll-contain">
              <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col px-5 py-7 sm:px-9 sm:py-9">
                <input
                  ref={titleInputRef}
                  type="text"
                  value={activeNote.title}
                  onChange={(e) => updateActiveNote(() => ({ title: e.target.value }))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === 'ArrowDown') {
                      e.preventDefault();
                      focusLine(0, 'start');
                    }
                  }}
                  placeholder="Sem título"
                  autoComplete="off"
                  spellCheck={enableSpellcheck}
                  className="w-full bg-transparent px-0 py-0 text-[1.65rem] sm:text-[1.95rem] font-semibold tracking-tight leading-tight text-[var(--text-primary)] placeholder:text-[var(--text-muted)] hover:bg-transparent focus:bg-transparent"
                />

                <div className="h-5 shrink-0" />

                <div ref={liveEditorRef} className="flex w-full flex-col">
                  {isBulkEdit ? (
                    <textarea
                      ref={bulkInputRef}
                      value={activeNote.content}
                      spellCheck={enableSpellcheck}
                      onChange={(e) => {
                        const val = e.target.value;
                        e.target.style.height = 'auto';
                        e.target.style.height = `${Math.max(e.target.scrollHeight, 320)}px`;
                        updateActiveNote(() => ({ content: val }));
                      }}
                      onKeyDown={(e) => {
                        if (
                          handleAutoPair(e, (nextVal, s, en) => {
                            updateActiveNote(() => ({ content: nextVal }));
                            window.requestAnimationFrame(() => {
                              if (bulkInputRef.current) {
                                bulkInputRef.current.setSelectionRange(s, en);
                              }
                            });
                          })
                        ) {
                          return;
                        }
                        if (e.key === 'Escape') {
                          e.preventDefault();
                          setIsBulkEdit(false);
                          setBulkSelection(null);
                          setActiveLineIndex(-1);
                        }
                      }}
                      onMouseUp={(e) => {
                        const target = e.currentTarget;
                        window.setTimeout(() => {
                          if (!isBulkEdit) return;
                          if (target.selectionStart !== target.selectionEnd) return;
                          const pos = target.selectionStart;
                          const before = target.value.slice(0, pos);
                          const lineIdx = before.split('\n').length - 1;
                          const lastNewline = before.lastIndexOf('\n');
                          const col = lastNewline === -1 ? pos : pos - lastNewline - 1;
                          setIsBulkEdit(false);
                          setBulkSelection(null);
                          focusLine(lineIdx, col);
                        }, 0);
                      }}
                      onBlur={() => {
                        window.setTimeout(() => {
                          setIsBulkEdit(false);
                          setBulkSelection(null);
                        }, 40);
                      }}
                      className="w-full min-h-[320px] resize-none overflow-hidden bg-transparent p-0 text-[15.5px] leading-[1.75] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] hover:bg-transparent focus:bg-transparent"
                      placeholder="Comece a escrever..."
                    />
                  ) : (
                    lines.map((lineText, idx) => {
                      const isEditingLine = idx === activeLineIndex;
                      return (
                        <div
                          key={idx}
                          ref={(el) => {
                            if (el) lineRowRefs.current.set(idx, el);
                            else lineRowRefs.current.delete(idx);
                          }}
                          className="relative min-h-[1.75rem] text-[15.5px] leading-[1.75] cursor-text rounded"
                          onClick={(e) => {
                            const sel = window.getSelection();
                            if (sel && !sel.isCollapsed) return;
                            const target = e.target as HTMLElement;
                            if (target.closest('a, button')) return;
                            focusLine(idx, 'end');
                          }}
                          onMouseUp={() => {
                            const sel = window.getSelection();
                            if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;
                            if (!liveEditorRef.current?.contains(sel.getRangeAt(0).commonAncestorContainer)) {
                              return;
                            }
                            const selectedText = sel.toString();
                            const idxInFull = activeNote.content.indexOf(selectedText);
                            if (selectedText && idxInFull !== -1) {
                              sel.removeAllRanges();
                              setBulkSelection({
                                start: idxInFull,
                                end: idxInFull + selectedText.length,
                              });
                              setIsBulkEdit(true);
                              setActiveLineIndex(-1);
                            }
                          }}
                        >
                          {isEditingLine ? (
                            <textarea
                              ref={activeLineInputRef}
                              rows={1}
                              value={lineText}
                              spellCheck={enableSpellcheck}
                              placeholder={
                                lines.length === 1 && lineText === '' ? 'Comece a escrever...' : ''
                              }
                              onChange={(e) => {
                                const val = e.target.value;
                                e.target.style.height = 'auto';
                                e.target.style.height = `${e.target.scrollHeight}px`;
                                const arr = activeNote.content.split('\n');
                                arr[idx] = val;
                                updateActiveNote(() => ({ content: arr.join('\n') }));
                              }}
                              onKeyDown={(e) => handleLineKeyDown(e, idx)}
                              onBlur={() => {
                                if (isNavigatingLinesRef.current) return;
                                window.setTimeout(() => {
                                  if (!isNavigatingLinesRef.current) {
                                    setActiveLineIndex((curr) => (curr === idx ? -1 : curr));
                                  }
                                }, 40);
                              }}
                              className="block w-full resize-none overflow-hidden bg-transparent p-0 text-[15.5px] leading-[1.75] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] hover:bg-transparent focus:bg-transparent"
                            />
                          ) : (
                            renderLineView(lineText, idx, codeFlags[idx] ?? 'normal')
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Clickable bottom tail */}
                {!isBulkEdit && (
                  <div
                    onClick={() => focusLine(Math.max(0, lines.length - 1), 'end')}
                    className="min-h-[24vh] flex-1 cursor-text"
                  />
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center p-6 text-center space-y-3">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                Nenhuma nota aberta
              </p>
              <button
                type="button"
                onClick={() => createNote('Nova nota', null, true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                Criar primeira nota
              </button>
            </div>
          )}
        </div>

        {/* Desktop Right Connections Panel */}
        <aside
          className={`hidden lg:flex flex-col shrink-0 border-l border-[var(--divider)] bg-[var(--bg-surface)] transition-all duration-200 overflow-hidden ${
            state.rightOpen ? 'w-60 opacity-100' : 'w-0 opacity-0 border-l-0'
          }`}
        >
          <div className="w-60 h-full">{connectionsBody}</div>
        </aside>

        {/* Mobile Left Explorer Drawer */}
        {mobileLeftOpen && (
          <div className="fixed inset-0 z-40 flex lg:hidden">
            <div
              className="fixed inset-0 bg-black/45 backdrop-blur-[1px]"
              onClick={() => setMobileLeftOpen(false)}
            />
            <div className="relative z-10 h-full w-72 max-w-[85vw] bg-[var(--bg-surface)] shadow-2xl">
              {explorerBody}
            </div>
          </div>
        )}

        {/* Mobile Right Connections Drawer */}
        {mobileRightOpen && (
          <div className="fixed inset-0 z-40 flex justify-end lg:hidden">
            <div
              className="fixed inset-0 bg-black/45 backdrop-blur-[1px]"
              onClick={() => setMobileRightOpen(false)}
            />
            <div className="relative z-10 h-full w-72 max-w-[85vw] bg-[var(--bg-surface)] shadow-2xl">
              {connectionsBody}
            </div>
          </div>
        )}
      </div>

      {/* Quick Switcher Modal (Ctrl+K) */}
      {switcherOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 px-4 pt-[12vh] backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSwitcherOpen(false);
          }}
        >
          <div className="w-full max-w-lg overflow-hidden rounded-2xl bg-[var(--bg-surface)] shadow-2xl">
            <div className="flex items-center gap-3 border-b border-[var(--divider)] px-4 py-3">
              <Search className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
              <input
                ref={switcherInputRef}
                type="text"
                value={switcherQuery}
                onChange={(e) => {
                  setSwitcherQuery(e.target.value);
                  setSwitcherSelectedIdx(0);
                }}
                onKeyDown={(e) => {
                  const total = switcherMatches.length + (showCreateInSwitcher ? 1 : 0);
                  if (e.key === 'ArrowDown' && total > 0) {
                    e.preventDefault();
                    setSwitcherSelectedIdx((i) => (i + 1) % total);
                  } else if (e.key === 'ArrowUp' && total > 0) {
                    e.preventDefault();
                    setSwitcherSelectedIdx((i) => (i - 1 + total) % total);
                  } else if (e.key === 'Enter' && total > 0) {
                    e.preventDefault();
                    const picked = switcherMatches[switcherSelectedIdx];
                    if (picked) {
                      openNote(picked.id);
                      setSwitcherOpen(false);
                    } else if (showCreateInSwitcher) {
                      createNote(switcherTrimmed, null, false);
                      setSwitcherOpen(false);
                    }
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setSwitcherOpen(false);
                  }
                }}
                placeholder="Abrir ou criar uma nota..."
                autoComplete="off"
                className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] hover:bg-transparent"
              />
              <span className="font-mono-num shrink-0 text-[10px] text-[var(--text-muted)]">
                ESC
              </span>
            </div>

            <div className="max-h-72 overflow-y-auto p-2 space-y-0.5">
              {switcherMatches.map((note, idx) => (
                <button
                  key={note.id}
                  type="button"
                  onClick={() => {
                    openNote(note.id);
                    setSwitcherOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                    idx === switcherSelectedIdx
                      ? 'bg-[var(--bg-subtle-hover)] text-[var(--text-primary)]'
                      : 'text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  <span className="truncate">{note.title || 'Sem título'}</span>
                  <span className="shrink-0 text-xs text-[var(--text-muted)]">Abrir</span>
                </button>
              ))}

              {showCreateInSwitcher && (
                <button
                  type="button"
                  onClick={() => {
                    createNote(switcherTrimmed, null, false);
                    setSwitcherOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                    switcherSelectedIdx === switcherMatches.length
                      ? 'bg-[var(--bg-subtle-hover)] text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  <span className="truncate">Criar nota "{switcherTrimmed}"</span>
                  <span className="shrink-0 text-xs text-[var(--text-muted)]">Enter</span>
                </button>
              )}

              {switcherMatches.length === 0 && !showCreateInSwitcher && (
                <div className="px-3 py-6 text-center text-xs text-[var(--text-muted)]">
                  Nenhuma nota encontrada.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Knowledge Graph Modal */}
      {graphOpen && (
        <ZaiGraphModal
          notes={state.notes}
          activeNoteId={state.activeNoteId}
          onSelectNote={(id) => {
            openNote(id);
            setGraphOpen(false);
          }}
          onClose={() => setGraphOpen(false)}
        />
      )}

      {/* Dialog Modal (New folder / Rename folder / Delete confirmations) */}
      {dialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDialog(null);
          }}
        >
          <div className="w-full max-w-sm rounded-2xl bg-[var(--bg-surface)] p-5 shadow-2xl space-y-4">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              {dialog.kind === 'new-folder'
                ? 'Nova pasta'
                : dialog.kind === 'rename-folder'
                ? 'Renomear pasta'
                : dialog.kind === 'delete-folder'
                ? 'Excluir pasta'
                : 'Excluir nota'}
            </h3>

            {dialog.kind === 'delete-note' && (
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                Tem certeza que deseja excluir "{dialog.note.title || 'Sem título'}"?
              </p>
            )}

            {dialog.kind === 'delete-folder' && (
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                A pasta "{dialog.folder.name}" será removida e suas notas permanecerão acessíveis fora de pastas.
              </p>
            )}

            {(dialog.kind === 'new-folder' || dialog.kind === 'rename-folder') && (
              <input
                ref={dialogInputRef}
                type="text"
                value={dialog.value}
                onChange={(e) => setDialog({ ...dialog, value: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleConfirmDialog();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setDialog(null);
                  }
                }}
                autoComplete="off"
                className="w-full rounded-xl bg-[var(--bg-subtle)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            )}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDialog(null)}
                className="rounded-lg px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDialog}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  dialog.kind === 'delete-note' || dialog.kind === 'delete-folder'
                    ? 'bg-[var(--danger)] text-white'
                    : 'bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]'
                }`}
              >
                {dialog.kind === 'delete-note' || dialog.kind === 'delete-folder'
                  ? 'Excluir'
                  : dialog.kind === 'rename-folder'
                  ? 'Salvar'
                  : 'Criar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

interface ZaiGraphModalProps {
  notes: ZaiNote[];
  activeNoteId: string | null;
  onSelectNote: (id: string) => void;
  onClose: () => void;
}

const ZaiGraphModal: React.FC<ZaiGraphModalProps> = ({
  notes,
  activeNoteId,
  onSelectNote,
  onClose,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const nodes: GraphNode[] = [];
    const edges: GraphEdge[] = [];
    let animId = 0;
    let draggedNode: GraphNode | null = null;
    let dragStartX = 0;
    let dragStartY = 0;
    let wasDragged = false;

    const initLayout = () => {
      const rect = container.getBoundingClientRect();
      const w = Math.max(280, rect.width);
      const h = Math.max(240, rect.height);
      const dpr = window.devicePixelRatio || 1;
      canvas.width = w * dpr;
      canvas.height = h * dpr;

      if (nodes.length === 0) {
        const cx = w / 2;
        const cy = h / 2;
        const radius = Math.min(w, h) * 0.28;
        notes.forEach((n, i) => {
          const angle = (i / Math.max(1, notes.length)) * Math.PI * 2;
          nodes.push({
            id: n.id,
            title: n.title || 'Sem título',
            x: cx + Math.cos(angle) * radius,
            y: cy + Math.sin(angle) * radius,
            vx: 0,
            vy: 0,
          });
        });

        notes.forEach((n) => {
          const links = extractZaiWikiLinks(n.content);
          links.forEach((targetName) => {
            const target = findZaiNoteByTitle(notes, targetName);
            if (target && target.id !== n.id) {
              edges.push({ source: n.id, target: target.id });
            }
          });
        });
      }
    };

    initLayout();
    const ro = new ResizeObserver(() => initLayout());
    ro.observe(container);

    const readThemePalette = () => {
      const styles = getComputedStyle(document.documentElement);
      const textPrimary = styles.getPropertyValue('--text-primary').trim() || '#e4e4e7';
      const textSecondary = styles.getPropertyValue('--text-secondary').trim() || '#94a3b8';
      const textMuted = styles.getPropertyValue('--text-muted').trim() || '#64748b';
      const divider = styles.getPropertyValue('--divider').trim() || 'rgba(148,163,184,0.22)';
      return { textPrimary, textSecondary, textMuted, divider };
    };

    const draw = () => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const dpr = window.devicePixelRatio || 1;
      const w = canvas.width / dpr;
      const h = canvas.height / dpr;
      const palette = readThemePalette();

      // Force simulation
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        if (a !== draggedNode) {
          a.vx += (w / 2 - a.x) * 0.0022;
          a.vy += (h / 2 - a.y) * 0.0022;
        }
        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.sqrt(dx * dx + dy * dy) || 1;
          const repulse = 1500 / (dist * dist);
          const fx = (dx / dist) * repulse;
          const fy = (dy / dist) * repulse;
          if (a !== draggedNode) {
            a.vx -= fx;
            a.vy -= fy;
          }
          if (b !== draggedNode) {
            b.vx += fx;
            b.vy += fy;
          }
        }
      }

      for (const edge of edges) {
        const s = nodes.find((n) => n.id === edge.source);
        const t = nodes.find((n) => n.id === edge.target);
        if (!s || !t) continue;
        const dx = t.x - s.x;
        const dy = t.y - s.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        const pull = (dist - 120) * 0.004;
        const fx = (dx / dist) * pull;
        const fy = (dy / dist) * pull;
        if (s !== draggedNode) {
          s.vx += fx;
          s.vy += fy;
        }
        if (t !== draggedNode) {
          t.vx -= fx;
          t.vy -= fy;
        }
      }

      for (const n of nodes) {
        if (n === draggedNode) {
          n.vx = 0;
          n.vy = 0;
          continue;
        }
        n.vx *= 0.88;
        n.vy *= 0.88;
        n.x = Math.max(28, Math.min(w - 28, n.x + n.vx));
        n.y = Math.max(24, Math.min(h - 32, n.y + n.vy));
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      ctx.strokeStyle = palette.divider;
      ctx.lineWidth = 1.2;
      for (const edge of edges) {
        const s = nodes.find((n) => n.id === edge.source);
        const t = nodes.find((n) => n.id === edge.target);
        if (!s || !t) continue;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(t.x, t.y);
        ctx.stroke();
      }

      ctx.font = '12px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      for (const n of nodes) {
        const isActive = n.id === activeNoteId;
        ctx.beginPath();
        ctx.arc(n.x, n.y, isActive ? 7 : 5, 0, Math.PI * 2);
        ctx.fillStyle = isActive ? palette.textPrimary : palette.textMuted;
        ctx.fill();

        ctx.fillStyle = isActive ? palette.textPrimary : palette.textSecondary;
        ctx.fillText(n.title, n.x, n.y + 20);
      }

      ctx.restore();
      animId = window.requestAnimationFrame(draw);
    };

    animId = window.requestAnimationFrame(draw);

    const toCanvasCoords = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      return { x: clientX - rect.left, y: clientY - rect.top };
    };

    const onPointerDown = (e: PointerEvent) => {
      const { x, y } = toCanvasCoords(e.clientX, e.clientY);
      const hit = nodes.find((n) => Math.hypot(n.x - x, n.y - y) < 20);
      if (hit) {
        draggedNode = hit;
        dragStartX = x;
        dragStartY = y;
        wasDragged = false;
        canvas.setPointerCapture(e.pointerId);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!draggedNode) return;
      const { x, y } = toCanvasCoords(e.clientX, e.clientY);
      if (Math.hypot(x - dragStartX, y - dragStartY) > 5) {
        wasDragged = true;
      }
      draggedNode.x = x;
      draggedNode.y = y;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (draggedNode && !wasDragged) {
        onSelectNote(draggedNode.id);
      }
      draggedNode = null;
      if (canvas.hasPointerCapture(e.pointerId)) {
        canvas.releasePointerCapture(e.pointerId);
      }
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);

    return () => {
      window.cancelAnimationFrame(animId);
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
    };
  }, [activeNoteId, notes, onSelectNote]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3 sm:p-8 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Grafo de conhecimento Zai"
    >
      <div className="flex h-[75vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-[var(--bg-surface)] shadow-2xl">
        <div className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--divider)] px-4 sm:px-5">
          <span className="text-sm font-medium text-[var(--text-primary)]">
            Grafo de conhecimento
          </span>
          <div className="flex items-center gap-3">
            <span className="hidden sm:inline text-xs text-[var(--text-muted)]">
              Arraste os nós ou clique para abrir a nota
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar grafo"
              className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div ref={containerRef} className="relative flex-1 bg-[var(--bg-canvas)] overflow-hidden">
          <canvas ref={canvasRef} className="block h-full w-full cursor-pointer touch-none" />
        </div>
      </div>
    </div>
  );
};
