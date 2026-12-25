import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  ExternalLink,
  Grid,
  List,
  MapPin,
  NotebookPen,
  Pin,
  Plus,
  Search,
  Share2,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type {
  AppView,
  Character,
  JournalMention,
  MesaMsgState,
  MesaRole,
  MsgChat,
  SessionJournalEntry,
  ZaiNote,
} from '../types';
import {
  createJournalEntry,
  formatJournalDate,
  sortJournalEntries,
} from '../utils/journalStorage';
import { JournalEcosystemShareModal } from './JournalEcosystemShareModal';
import { ZaiWorkspace } from './ZaiWorkspace';
import { ZaiLogo } from './ZaiLogo';

const EMPTY_MSG_CHATS: MsgChat[] = [];
const EMPTY_ONLINE_CHAT_IDS: string[] = [];
const EMPTY_MESA_MSG_STATE: MesaMsgState = {
  accounts: [],
  threads: [],
  groups: [],
};

interface JournalViewProps {
  entries: SessionJournalEntry[];
  characters: Character[];
  onSaveEntries: (next: SessionJournalEntry[]) => void;
  onOpenCharacter: (characterId: string) => void;
  msgEnabled?: boolean;
  msgChats?: MsgChat[];
  msgOnlineChatIds?: string[];
  mesaRole?: MesaRole;
  mesaClientConnected?: boolean;
  mesaMsgState?: MesaMsgState;
  onShareToMsgChat?: (chatId: string, text: string) => Promise<void> | void;
  onShareToMesaThread?: (
    threadKey: string,
    fromAccountId: string,
    text: string
  ) => Promise<void> | void;
  onShareToMesaGroup?: (
    groupId: string,
    senderAccountId: string,
    text: string
  ) => Promise<void> | void;
  onShareToChannel?: (text: string) => Promise<void> | void;
  onShareTextToCharacter?: (
    characterId: string,
    text: string,
    senderName: string,
    target: 'notes' | 'events' | 'item'
  ) => Promise<void> | void;
  onShareTextToMesaFeed?: (text: string, senderName: string) => Promise<void> | void;
  onOpenView?: (view: AppView) => void;
  onNotify: (msg: string) => void;
  zaiEnabled?: boolean;
  zaiDefaultMode?: boolean;
  zaiShowConnections?: boolean;
  zaiSpellcheck?: boolean;
}

type DirectoryTab = 'sessions' | 'npcs' | 'locations';

interface AggregatedMention {
  key: string;
  name: string;
  notes: Array<{ sessionId: string; sessionLabel: string; note: string }>;
  sessions: Array<{ id: string; label: string; date: string }>;
}

function makeMentionId(): string {
  return `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function buildAggregatedMentions(
  entries: SessionJournalEntry[],
  field: 'npcs' | 'locations'
): AggregatedMention[] {
  const map = new Map<string, AggregatedMention>();
  for (const entry of sortJournalEntries(entries)) {
    const label = entry.title.trim()
      ? entry.title.trim()
      : entry.sessionNumber
      ? `Sessão ${String(entry.sessionNumber).padStart(2, '0')}`
      : 'Sem título';
    for (const item of entry[field]) {
      const cleanName = item.name.trim();
      if (!cleanName) continue;
      const key = cleanName.toLowerCase();
      let bucket = map.get(key);
      if (!bucket) {
        bucket = { key, name: cleanName, notes: [], sessions: [] };
        map.set(key, bucket);
      }
      if (!bucket.sessions.some((s) => s.id === entry.id)) {
        bucket.sessions.push({ id: entry.id, label, date: entry.date });
      }
      if (item.note.trim()) {
        bucket.notes.push({
          sessionId: entry.id,
          sessionLabel: label,
          note: item.note.trim(),
        });
      }
    }
  }
  return Array.from(map.values()).sort((a, b) => {
    if (b.sessions.length !== a.sessions.length) return b.sessions.length - a.sessions.length;
    return a.name.localeCompare(b.name, 'pt-BR');
  });
}

export const JournalView: React.FC<JournalViewProps> = ({
  entries,
  characters,
  onSaveEntries,
  onOpenCharacter,
  msgEnabled = false,
  msgChats = EMPTY_MSG_CHATS,
  msgOnlineChatIds = EMPTY_ONLINE_CHAT_IDS,
  mesaRole = 'idle',
  mesaClientConnected = false,
  mesaMsgState = EMPTY_MESA_MSG_STATE,
  onShareToMsgChat,
  onShareToMesaThread,
  onShareToMesaGroup,
  onShareToChannel,
  onShareTextToCharacter,
  onShareTextToMesaFeed,
  onOpenView,
  onNotify,
  zaiEnabled = true,
  zaiDefaultMode = false,
  zaiShowConnections = true,
  zaiSpellcheck = false,
}) => {
  const [journalMode, setJournalMode] = useState<'sessions' | 'zai'>(() =>
    zaiEnabled && zaiDefaultMode ? 'zai' : 'sessions'
  );
  const [tab, setTab] = useState<DirectoryTab>('sessions');
  const [activeId, setActiveId] = useState<string | null>(null);
  const [layout, setLayout] = useState<'grid' | 'list'>('grid');
  const [query, setQuery] = useState('');
  const [campaignFilter, setCampaignFilter] = useState('');
  const [shareEntry, setShareEntry] = useState<SessionJournalEntry | null>(null);
  const [shareZaiNote, setShareZaiNote] = useState<{
    note: ZaiNote;
    folderName?: string | null;
  } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!zaiEnabled && journalMode === 'zai') {
      setJournalMode('sessions');
    }
  }, [journalMode, zaiEnabled]);

  const sortedEntries = useMemo(() => sortJournalEntries(entries), [entries]);

  const campaigns = useMemo(() => {
    const set = new Set<string>();
    for (const e of entries) {
      if (e.campaign.trim()) set.add(e.campaign.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [entries]);

  const allNpcs = useMemo(() => buildAggregatedMentions(entries, 'npcs'), [entries]);
  const allLocations = useMemo(
    () => buildAggregatedMentions(entries, 'locations'),
    [entries]
  );

  const activeEntry = useMemo(
    () => (activeId ? entries.find((e) => e.id === activeId) ?? null : null),
    [activeId, entries]
  );

  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sortedEntries.filter((e) => {
      if (campaignFilter && e.campaign.trim() !== campaignFilter) return false;
      if (!q) return true;
      const haystack = [
        e.title,
        e.campaign,
        e.summary,
        e.highlights,
        e.loot,
        e.nextSteps,
        ...e.npcs.map((n) => `${n.name} ${n.note}`),
        ...e.locations.map((l) => `${l.name} ${l.note}`),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [campaignFilter, query, sortedEntries]);

  const filteredNpcs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allNpcs;
    return allNpcs.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.notes.some((n) => n.note.toLowerCase().includes(q))
    );
  }, [allNpcs, query]);

  const filteredLocations = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allLocations;
    return allLocations.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.notes.some((n) => n.note.toLowerCase().includes(q))
    );
  }, [allLocations, query]);

  const updateEntry = (id: string, patch: Partial<SessionJournalEntry>) => {
    const now = Date.now();
    onSaveEntries(
      entries.map((e) => (e.id === id ? { ...e, ...patch, updatedAt: now } : e))
    );
  };

  const handleCreate = () => {
    const fresh = createJournalEntry(entries, campaignFilter);
    onSaveEntries([fresh, ...entries]);
    setActiveId(fresh.id);
    setConfirmDelete(false);
    setShareEntry(null);
  };

  const handleDelete = (id: string) => {
    onSaveEntries(entries.filter((e) => e.id !== id));
    setActiveId(null);
    setConfirmDelete(false);
    onNotify('Registro excluído.');
  };

  const handleTogglePin = (entry: SessionJournalEntry, e?: React.MouseEvent) => {
    e?.stopPropagation();
    updateEntry(entry.id, { pinned: !entry.pinned });
  };

  const handleAddMention = (
    entry: SessionJournalEntry,
    field: 'npcs' | 'locations',
    name = '',
    note = ''
  ) => {
    const existing = entry[field];
    if (name && existing.some((m) => m.name.trim().toLowerCase() === name.trim().toLowerCase())) {
      return;
    }
    const next: JournalMention[] = [
      ...existing,
      { id: makeMentionId(), name, note },
    ];
    updateEntry(entry.id, { [field]: next });
  };

  const handleUpdateMention = (
    entry: SessionJournalEntry,
    field: 'npcs' | 'locations',
    mentionId: string,
    patch: Partial<JournalMention>
  ) => {
    const next = entry[field].map((m) =>
      m.id === mentionId ? { ...m, ...patch } : m
    );
    updateEntry(entry.id, { [field]: next });
  };

  const handleRemoveMention = (
    entry: SessionJournalEntry,
    field: 'npcs' | 'locations',
    mentionId: string
  ) => {
    const next = entry[field].filter((m) => m.id !== mentionId);
    updateEntry(entry.id, { [field]: next });
  };

  const handleToggleCharacter = (entry: SessionJournalEntry, charId: string) => {
    const exists = entry.characterIds.includes(charId);
    const next = exists
      ? entry.characterIds.filter((id) => id !== charId)
      : [...entry.characterIds, charId];
    updateEntry(entry.id, { characterIds: next });
  };

  /* ---------- Zai Mode (Core Plugin Beta) ---------- */
  if (zaiEnabled && journalMode === 'zai' && !activeEntry) {
    return (
      <>
        <ZaiWorkspace
          showConnectionsByDefault={zaiShowConnections}
          enableSpellcheck={zaiSpellcheck}
          onSwitchToClassic={() => {
            setShareZaiNote(null);
            setJournalMode('sessions');
          }}
          onShareNote={(note, folderName) => {
            setShareEntry(null);
            setShareZaiNote({ note, folderName });
          }}
          onNotify={onNotify}
        />

        <JournalEcosystemShareModal
          entry={null}
          zaiNote={shareZaiNote}
          onClose={() => setShareZaiNote(null)}
          msgEnabled={msgEnabled}
          characters={characters}
          msgChats={msgChats}
          msgOnlineChatIds={msgOnlineChatIds}
          mesaRole={mesaRole}
          mesaClientConnected={mesaClientConnected}
          mesaMsgState={mesaMsgState}
          onShareToMsgChat={onShareToMsgChat}
          onShareToMesaThread={onShareToMesaThread}
          onShareToMesaGroup={onShareToMesaGroup}
          onShareToChannel={onShareToChannel}
          onShareTextToCharacter={onShareTextToCharacter}
          onShareTextToMesaFeed={onShareTextToMesaFeed}
          onOpenView={onOpenView}
          onNotify={onNotify}
        />
      </>
    );
  }

  /* ---------- Editor View ---------- */
  if (activeEntry) {
    const existingNpcNames = new Set(
      activeEntry.npcs.map((n) => n.name.trim().toLowerCase()).filter(Boolean)
    );
    const suggestedNpcs = allNpcs
      .filter((n) => !existingNpcNames.has(n.key))
      .slice(0, 6);

    const existingLocNames = new Set(
      activeEntry.locations.map((l) => l.name.trim().toLowerCase()).filter(Boolean)
    );
    const suggestedLocs = allLocations
      .filter((l) => !existingLocNames.has(l.key))
      .slice(0, 6);

    return (
      <div className="mx-auto max-w-3xl space-y-5 pb-12">
        {/* Sticky Action Bar */}
        <div className="sticky top-14 md:top-0 z-10 -mx-4 md:mx-0 bg-[var(--bg-canvas)]/95 px-4 py-3 md:px-0 backdrop-blur-sm flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setActiveId(null);
              setConfirmDelete(false);
              setShareEntry(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Diário
          </button>

          <div className="flex items-center gap-1.5">
            <span className="hidden sm:inline text-[11px] text-[var(--text-muted)] mr-1">
              Salvo automaticamente
            </span>
            <button
              type="button"
              onClick={() => handleTogglePin(activeEntry)}
              className={`rounded-lg p-2 transition-colors ${
                activeEntry.pinned
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                  : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
              title={activeEntry.pinned ? 'Desafixar' : 'Fixar no topo'}
              aria-label={activeEntry.pinned ? 'Desafixar' : 'Fixar no topo'}
            >
              <Pin className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setShareEntry(activeEntry)}
              className="rounded-lg bg-[var(--bg-subtle)] p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle-hover)] hover:text-[var(--text-primary)] transition-colors"
              title="Compartilhar"
              aria-label="Compartilhar"
            >
              <Share2 className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="rounded-lg bg-[var(--bg-subtle)] p-2 text-[var(--text-secondary)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger)] transition-colors"
              title="Excluir sessão"
              aria-label="Excluir sessão"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {confirmDelete && (
          <div className="rounded-xl bg-[var(--danger-bg)] p-3.5 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-[var(--danger)]">
              Excluir este registro de sessão permanentemente?
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="rounded-lg bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)]"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => handleDelete(activeEntry.id)}
                className="rounded-lg bg-[var(--danger)] px-3 py-1.5 text-xs font-medium text-white"
              >
                Excluir
              </button>
            </div>
          </div>
        )}

        {/* Title & Metadata Card */}
        <section className="rounded-2xl bg-[var(--bg-surface)] p-5 space-y-4">
          <input
            type="text"
            value={activeEntry.title}
            maxLength={160}
            onChange={(e) => updateEntry(activeEntry.id, { title: e.target.value })}
            placeholder="Título da sessão (ex.: A taverna do corvo)"
            className="w-full rounded-xl bg-[var(--bg-subtle)] px-3.5 py-2.5 text-base font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                Número da sessão
              </label>
              <input
                type="number"
                min={1}
                step={1}
                value={activeEntry.sessionNumber ?? ''}
                onChange={(e) => {
                  const val = e.target.value.trim();
                  updateEntry(activeEntry.id, {
                    sessionNumber: val ? Math.max(1, Math.floor(Number(val))) : undefined,
                  });
                }}
                placeholder="Ex.: 4"
                className="mt-1 w-full rounded-lg bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--text-primary)] font-mono-num"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                Data
              </label>
              <input
                type="date"
                value={activeEntry.date}
                onChange={(e) => updateEntry(activeEntry.id, { date: e.target.value })}
                className="mt-1 w-full rounded-lg bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--text-primary)]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                Campanha / Mesa
              </label>
              <input
                type="text"
                list="yuki-journal-campaigns"
                maxLength={80}
                value={activeEntry.campaign}
                onChange={(e) => updateEntry(activeEntry.id, { campaign: e.target.value })}
                placeholder="Opcional"
                className="mt-1 w-full rounded-lg bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--text-primary)]"
              />
              <datalist id="yuki-journal-campaigns">
                {campaigns.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
          </div>

          {characters.length > 0 && (
            <div className="space-y-2 pt-1">
              <div className="text-[11px] font-medium text-[var(--text-secondary)]">
                Personagens presentes
              </div>
              <div className="flex flex-wrap gap-1.5">
                {characters.map((ch) => {
                  const selected = activeEntry.characterIds.includes(ch.id);
                  return (
                    <div
                      key={ch.id}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs transition-colors ${
                        selected
                          ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                          : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle-hover)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleToggleCharacter(activeEntry, ch.id)}
                        className="font-medium"
                      >
                        {ch.name || 'Sem nome'}
                      </button>
                      {selected && (
                        <button
                          type="button"
                          onClick={() => onOpenCharacter(ch.id)}
                          title="Abrir ficha"
                          aria-label={`Abrir ficha de ${ch.name || 'personagem'}`}
                          className="ml-0.5 opacity-80 hover:opacity-100"
                        >
                          <ExternalLink className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Summary */}
        <section className="rounded-2xl bg-[var(--bg-surface)] p-5 space-y-2">
          <label
            htmlFor="journal-summary"
            className="block text-xs font-semibold text-[var(--text-primary)]"
          >
            Resumo da sessão
          </label>
          <textarea
            id="journal-summary"
            rows={5}
            value={activeEntry.summary}
            onChange={(e) => updateEntry(activeEntry.id, { summary: e.target.value })}
            placeholder="O que aconteceu hoje? Escreva o resumo livre da sessão..."
            className="w-full rounded-xl bg-[var(--bg-subtle)] px-3.5 py-2.5 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] resize-y"
          />
        </section>

        {/* Highlights / Clues */}
        <section className="rounded-2xl bg-[var(--bg-surface)] p-5 space-y-2">
          <label
            htmlFor="journal-highlights"
            className="block text-xs font-semibold text-[var(--text-primary)]"
          >
            Acontecimentos, decisões e pistas
          </label>
          <textarea
            id="journal-highlights"
            rows={3}
            value={activeEntry.highlights}
            onChange={(e) => updateEntry(activeEntry.id, { highlights: e.target.value })}
            placeholder="Segredos descobertos, escolhas importantes, combates marcantes..."
            className="w-full rounded-xl bg-[var(--bg-subtle)] px-3.5 py-2.5 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] resize-y"
          />
        </section>

        {/* NPCs */}
        <section className="rounded-2xl bg-[var(--bg-surface)] p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
              <UserCheck className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
              NPCs encontrados
            </h3>
            <button
              type="button"
              onClick={() => handleAddMention(activeEntry, 'npcs')}
              className="inline-flex items-center gap-1 rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
            >
              <Plus className="h-3 w-3" />
              Adicionar
            </button>
          </div>

          {activeEntry.npcs.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              Nenhum NPC registrado nesta sessão.
            </p>
          ) : (
            <div className="space-y-2">
              {activeEntry.npcs.map((npc) => (
                <div
                  key={npc.id}
                  className="grid grid-cols-1 sm:grid-cols-[1fr_1.6fr_auto] gap-2 rounded-xl bg-[var(--bg-subtle)] p-2.5 items-start"
                >
                  <input
                    type="text"
                    value={npc.name}
                    maxLength={120}
                    onChange={(e) =>
                      handleUpdateMention(activeEntry, 'npcs', npc.id, {
                        name: e.target.value,
                      })
                    }
                    placeholder="Nome do NPC"
                    className="w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)]"
                  />
                  <input
                    type="text"
                    value={npc.note}
                    maxLength={1000}
                    onChange={(e) =>
                      handleUpdateMention(activeEntry, 'npcs', npc.id, {
                        note: e.target.value,
                      })
                    }
                    placeholder="Nota rápida (papel, relação, pista...)"
                    className="w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                  />
                  <button
                    type="button"
                    onClick={() => handleRemoveMention(activeEntry, 'npcs', npc.id)}
                    className="justify-self-end rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger)] transition-colors"
                    aria-label="Remover NPC"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {suggestedNpcs.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[10px] text-[var(--text-muted)]">Já conhecidos:</span>
              {suggestedNpcs.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => handleAddMention(activeEntry, 'npcs', item.name)}
                  className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle-hover)] hover:text-[var(--text-primary)] transition-colors"
                >
                  + {item.name}
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Locations */}
        <section className="rounded-2xl bg-[var(--bg-surface)] p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
              <MapPin className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
              Locais visitados
            </h3>
            <button
              type="button"
              onClick={() => handleAddMention(activeEntry, 'locations')}
              className="inline-flex items-center gap-1 rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
            >
              <Plus className="h-3 w-3" />
              Adicionar
            </button>
          </div>

          {activeEntry.locations.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              Nenhum local registrado nesta sessão.
            </p>
          ) : (
            <div className="space-y-2">
              {activeEntry.locations.map((loc) => (
                <div
                  key={loc.id}
                  className="grid grid-cols-1 sm:grid-cols-[1fr_1.6fr_auto] gap-2 rounded-xl bg-[var(--bg-subtle)] p-2.5 items-start"
                >
                  <input
                    type="text"
                    value={loc.name}
                    maxLength={120}
                    onChange={(e) =>
                      handleUpdateMention(activeEntry, 'locations', loc.id, {
                        name: e.target.value,
                      })
                    }
                    placeholder="Nome do local"
                    className="w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)]"
                  />
                  <input
                    type="text"
                    value={loc.note}
                    maxLength={1000}
                    onChange={(e) =>
                      handleUpdateMention(activeEntry, 'locations', loc.id, {
                        note: e.target.value,
                      })
                    }
                    placeholder="Detalhes, segredos, clima..."
                    className="w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                  />
                  <button
                    type="button"
                    onClick={() => handleRemoveMention(activeEntry, 'locations', loc.id)}
                    className="justify-self-end rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger)] transition-colors"
                    aria-label="Remover local"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {suggestedLocs.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[10px] text-[var(--text-muted)]">Já visitados:</span>
              {suggestedLocs.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => handleAddMention(activeEntry, 'locations', item.name)}
                  className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle-hover)] hover:text-[var(--text-primary)] transition-colors"
                >
                  + {item.name}
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Loot & Next Steps */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <section className="rounded-2xl bg-[var(--bg-surface)] p-5 space-y-2">
            <label
              htmlFor="journal-loot"
              className="block text-xs font-semibold text-[var(--text-primary)]"
            >
              Recompensas, itens e XP
            </label>
            <textarea
              id="journal-loot"
              rows={3}
              value={activeEntry.loot}
              onChange={(e) => updateEntry(activeEntry.id, { loot: e.target.value })}
              placeholder="XP ganho, dinheiro, itens encontrados..."
              className="w-full rounded-xl bg-[var(--bg-subtle)] px-3.5 py-2.5 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] resize-y"
            />
          </section>

          <section className="rounded-2xl bg-[var(--bg-surface)] p-5 space-y-2">
            <label
              htmlFor="journal-next"
              className="block text-xs font-semibold text-[var(--text-primary)]"
            >
              Próxima sessão e ganchos
            </label>
            <textarea
              id="journal-next"
              rows={3}
              value={activeEntry.nextSteps}
              onChange={(e) => updateEntry(activeEntry.id, { nextSteps: e.target.value })}
              placeholder="Onde pararam, dúvidas em aberto, planos..."
              className="w-full rounded-xl bg-[var(--bg-subtle)] px-3.5 py-2.5 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] resize-y"
            />
          </section>
        </div>

        <JournalEcosystemShareModal
          entry={shareEntry}
          onClose={() => setShareEntry(null)}
          msgEnabled={msgEnabled}
          characters={characters}
          msgChats={msgChats}
          msgOnlineChatIds={msgOnlineChatIds}
          mesaRole={mesaRole}
          mesaClientConnected={mesaClientConnected}
          mesaMsgState={mesaMsgState}
          onShareToMsgChat={onShareToMsgChat}
          onShareToMesaThread={onShareToMesaThread}
          onShareToMesaGroup={onShareToMesaGroup}
          onShareToChannel={onShareToChannel}
          onShareTextToCharacter={onShareTextToCharacter}
          onShareTextToMesaFeed={onShareTextToMesaFeed}
          onOpenView={onOpenView}
          onNotify={onNotify}
        />
      </div>
    );
  }

  /* ---------- Overview / List View ---------- */
  return (
    <div className="mx-auto max-w-5xl space-y-5 pb-10">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
            Diário
          </h1>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            {entries.length === 0
              ? 'Resumos de sessão, NPCs, locais e próximos passos.'
              : `${entries.length} sess${entries.length === 1 ? 'ão' : 'ões'} · ${allNpcs.length} NPC${allNpcs.length === 1 ? '' : 's'} · ${allLocations.length} loca${allLocations.length === 1 ? 'l' : 'is'}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {zaiEnabled && (
            <div className="inline-flex rounded-xl bg-[var(--bg-surface)] p-1">
              <button
                type="button"
                className="rounded-lg bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] shadow-sm whitespace-nowrap"
              >
                Sessões
              </button>
              <button
                type="button"
                onClick={() => setJournalMode('zai')}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors whitespace-nowrap"
              >
                <ZaiLogo className="h-3.5 w-3.5 shrink-0" />
                <span>Zai · Beta</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={handleCreate}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            Nova sessão
          </button>
        </div>
      </div>

      {/* Tabs + Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--bg-surface)] p-1 w-full sm:w-auto sm:min-w-[270px]">
          {(
            [
              { id: 'sessions', label: 'Sessões' },
              { id: 'npcs', label: 'NPCs' },
              { id: 'locations', label: 'Locais' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                tab === item.id
                  ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex min-w-0 items-center gap-2 flex-1 sm:flex-none sm:justify-end">
          <div className="relative min-w-0 flex-1 sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                tab === 'npcs'
                  ? 'Buscar NPC...'
                  : tab === 'locations'
                  ? 'Buscar local...'
                  : 'Buscar no diário...'
              }
              className="w-full rounded-xl bg-[var(--bg-surface)] py-2 pl-9 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
          </div>

          {tab === 'sessions' && entries.length > 0 && (
            <div className="flex items-center gap-0.5 rounded-xl bg-[var(--bg-surface)] p-1">
              <button
                type="button"
                onClick={() => setLayout('grid')}
                className={`rounded-lg p-1.5 transition-colors ${
                  layout === 'grid'
                    ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
                aria-label="Grade"
              >
                <Grid className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setLayout('list')}
                className={`rounded-lg p-1.5 transition-colors ${
                  layout === 'list'
                    ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
                aria-label="Lista"
              >
                <List className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Campaign Filter Chips */}
      {tab === 'sessions' && campaigns.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCampaignFilter('')}
            className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
              !campaignFilter
                ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Todas
          </button>
          {campaigns.map((camp) => (
            <button
              key={camp}
              type="button"
              onClick={() => setCampaignFilter(camp === campaignFilter ? '' : camp)}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                campaignFilter === camp
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                  : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {camp}
            </button>
          ))}
        </div>
      )}

      {/* Sessions Tab Content */}
      {tab === 'sessions' && (
        <>
          {entries.length === 0 ? (
            <div className="rounded-2xl bg-[var(--bg-surface)] px-6 py-14 text-center space-y-3">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--bg-subtle)] text-[var(--text-muted)]">
                <NotebookPen className="h-6 w-6" />
              </div>
              <div className="space-y-1">
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  Nenhuma sessão registrada ainda
                </h2>
                <p className="mx-auto max-w-xs text-xs text-[var(--text-secondary)]">
                  Anote o resumo de cada encontro, os NPCs encontrados, locais visitados
                  e o gancho da próxima sessão.
                </p>
              </div>
              <button
                type="button"
                onClick={handleCreate}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                Registrar primeira sessão
              </button>
            </div>
          ) : filteredEntries.length === 0 ? (
            <div className="rounded-2xl bg-[var(--bg-surface)] px-6 py-10 text-center text-xs text-[var(--text-secondary)]">
              Nenhuma sessão encontrada para essa busca.
            </div>
          ) : layout === 'grid' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {filteredEntries.map((entry) => {
                const npcCount = entry.npcs.filter((n) => n.name.trim()).length;
                const locCount = entry.locations.filter((l) => l.name.trim()).length;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => {
                      setActiveId(entry.id);
                      setConfirmDelete(false);
                      setShareEntry(null);
                    }}
                    className="group flex flex-col justify-between rounded-2xl bg-[var(--bg-surface)] p-4 text-left hover:bg-[var(--bg-subtle)] transition-colors min-h-[148px]"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                          {entry.sessionNumber && (
                            <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                              #{String(entry.sessionNumber).padStart(2, '0')}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="h-3 w-3" />
                            {formatJournalDate(entry.date)}
                          </span>
                        </div>
                        <div className="flex items-center gap-0.5">
                          <span
                            role="button"
                            tabIndex={0}
                            onClick={(e) => {
                              e.stopPropagation();
                              setShareEntry(entry);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                e.stopPropagation();
                                setShareEntry(entry);
                              }
                            }}
                            className="rounded-md p-1 text-[var(--text-muted)] opacity-0 group-hover:opacity-100 hover:text-[var(--text-primary)] transition-colors"
                            title="Compartilhar"
                          >
                            <Share2 className="h-3.5 w-3.5" />
                          </span>
                          <span
                            role="button"
                            tabIndex={0}
                            onClick={(e) => handleTogglePin(entry, e)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                e.stopPropagation();
                                handleTogglePin(entry);
                              }
                            }}
                            className={`rounded-md p-1 transition-colors ${
                              entry.pinned
                                ? 'text-[var(--text-primary)]'
                                : 'text-[var(--text-muted)] opacity-0 group-hover:opacity-100 hover:text-[var(--text-primary)]'
                            }`}
                            title={entry.pinned ? 'Desafixar' : 'Fixar'}
                          >
                            <Pin className="h-3.5 w-3.5" />
                          </span>
                        </div>
                      </div>

                      <div>
                        <h3 className="line-clamp-1 text-sm font-semibold text-[var(--text-primary)]">
                          {entry.title.trim() || 'Sessão sem título'}
                        </h3>
                        {entry.campaign.trim() && (
                          <div className="mt-0.5 text-[11px] text-[var(--text-muted)] truncate">
                            {entry.campaign}
                          </div>
                        )}
                      </div>

                      <p className="line-clamp-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                        {entry.summary.trim() || entry.highlights.trim() || 'Sem resumo ainda.'}
                      </p>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-[var(--text-muted)]">
                      {entry.characterIds.length > 0 && (
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3 w-3" />
                          {entry.characterIds.length}
                        </span>
                      )}
                      {npcCount > 0 && (
                        <span className="inline-flex items-center gap-1">
                          <UserCheck className="h-3 w-3" />
                          {npcCount} NPC{npcCount === 1 ? '' : 's'}
                        </span>
                      )}
                      {locCount > 0 && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3 w-3" />
                          {locCount} loca{locCount === 1 ? 'l' : 'is'}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="divide-y divide-[var(--divider)] rounded-2xl bg-[var(--bg-surface)] px-4">
              {filteredEntries.map((entry) => {
                const npcCount = entry.npcs.filter((n) => n.name.trim()).length;
                const locCount = entry.locations.filter((l) => l.name.trim()).length;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => {
                      setActiveId(entry.id);
                      setConfirmDelete(false);
                      setShareEntry(null);
                    }}
                    className="flex w-full items-center justify-between gap-4 py-3.5 text-left hover:opacity-80 transition-opacity"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-2">
                        {entry.pinned && (
                          <Pin className="h-3 w-3 shrink-0 text-[var(--text-primary)]" />
                        )}
                        {entry.sessionNumber && (
                          <span className="font-mono-num shrink-0 text-xs font-semibold text-[var(--text-muted)]">
                            #{String(entry.sessionNumber).padStart(2, '0')}
                          </span>
                        )}
                        <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                          {entry.title.trim() || 'Sessão sem título'}
                        </span>
                        {entry.campaign.trim() && (
                          <span className="hidden sm:inline truncate text-[11px] text-[var(--text-muted)]">
                            · {entry.campaign}
                          </span>
                        )}
                      </div>
                      <p className="truncate text-xs text-[var(--text-secondary)]">
                        {entry.summary.trim() || entry.highlights.trim() || 'Sem resumo ainda.'}
                      </p>
                    </div>
                    <div className="shrink-0 text-right space-y-0.5">
                      <div className="text-[11px] text-[var(--text-muted)]">
                        {formatJournalDate(entry.date)}
                      </div>
                      {(npcCount > 0 || locCount > 0) && (
                        <div className="text-[10px] text-[var(--text-muted)]">
                          {[
                            npcCount > 0 ? `${npcCount} NPC${npcCount === 1 ? '' : 's'}` : '',
                            locCount > 0 ? `${locCount} loca${locCount === 1 ? 'l' : 'is'}` : '',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* NPCs Directory Tab */}
      {tab === 'npcs' && (
        <DirectoryList
          emptyTitle="Nenhum NPC registrado ainda"
          emptyHint="Adicione NPCs dentro de qualquer sessão para consultar todos aqui."
          items={filteredNpcs}
          onOpenSession={(sessionId) => {
            setActiveId(sessionId);
            setConfirmDelete(false);
            setShareEntry(null);
          }}
        />
      )}

      {/* Locations Directory Tab */}
      {tab === 'locations' && (
        <DirectoryList
          emptyTitle="Nenhum local registrado ainda"
          emptyHint="Adicione locais visitados dentro das sessões para montar seu índice."
          items={filteredLocations}
          onOpenSession={(sessionId) => {
            setActiveId(sessionId);
            setConfirmDelete(false);
            setShareEntry(null);
          }}
        />
      )}

      <JournalEcosystemShareModal
        entry={shareEntry}
        onClose={() => setShareEntry(null)}
        msgEnabled={msgEnabled}
        characters={characters}
        msgChats={msgChats}
        msgOnlineChatIds={msgOnlineChatIds}
        mesaRole={mesaRole}
        mesaClientConnected={mesaClientConnected}
        mesaMsgState={mesaMsgState}
        onShareToMsgChat={onShareToMsgChat}
        onShareToMesaThread={onShareToMesaThread}
        onShareToMesaGroup={onShareToMesaGroup}
        onShareToChannel={onShareToChannel}
        onShareTextToCharacter={onShareTextToCharacter}
        onShareTextToMesaFeed={onShareTextToMesaFeed}
        onOpenView={onOpenView}
        onNotify={onNotify}
      />
    </div>
  );
};

interface DirectoryListProps {
  emptyTitle: string;
  emptyHint: string;
  items: AggregatedMention[];
  onOpenSession: (sessionId: string) => void;
}

const DirectoryList: React.FC<DirectoryListProps> = ({
  emptyTitle,
  emptyHint,
  items,
  onOpenSession,
}) => {
  if (items.length === 0) {
    return (
      <div className="rounded-2xl bg-[var(--bg-surface)] px-6 py-12 text-center space-y-1">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
          {emptyTitle}
        </h3>
        <p className="text-xs text-[var(--text-secondary)]">{emptyHint}</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      {items.map((item) => (
        <div
          key={item.key}
          className="rounded-2xl bg-[var(--bg-surface)] p-4 space-y-2.5"
        >
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              {item.name}
            </h3>
            <span className="shrink-0 font-mono-num text-[11px] text-[var(--text-muted)]">
              {item.sessions.length} sess{item.sessions.length === 1 ? 'ão' : 'ões'}
            </span>
          </div>

          {item.notes.length > 0 && (
            <div className="space-y-1.5">
              {item.notes.map((n, idx) => (
                <p
                  key={`${n.sessionId}_${idx}`}
                  className="text-xs leading-relaxed text-[var(--text-secondary)]"
                >
                  {n.note}
                </p>
              ))}
            </div>
          )}

          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {item.sessions.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => onOpenSession(s.id)}
                className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle-hover)] hover:text-[var(--text-primary)] transition-colors"
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
};
