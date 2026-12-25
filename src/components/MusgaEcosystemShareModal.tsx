import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Headphones,
  MessageSquare,
  NotebookPen,
  Radio,
  Send,
  Share2,
  X,
  Zap,
} from 'lucide-react';
import type {
  AppView,
  Character,
  MesaMsgState,
  MesaRole,
  MsgChat,
  MusgaTrack,
  SessionJournalEntry,
} from '../types';
import {
  NEW_JOURNAL_ENTRY_ID,
  sortJournalEntries,
  type JournalTextTarget,
} from '../utils/journalStorage';
import {
  buildShareFileFromDataUrl,
  downloadDataUrl,
  extractMimeFromDataUrl,
} from '../utils/externalShare';
import {
  MAX_AUDIO_BYTES,
  MAX_AUDIO_DATA_URL_LEN,
  isAudioDataUrl,
  sanitizeAudioDuration,
} from '../utils/msgMediaDb';
import { formatBytes } from '../utils/storageMetrics';
import { TonalSelect } from './TonalSelect';

export interface MusgaMsgMetaPayload {
  audioDataUrl?: string;
  audioDuration?: number;
  forwardedFrom?: string;
}

interface MusgaEcosystemShareModalProps {
  tracks: MusgaTrack[] | null;
  onClose: () => void;
  msgEnabled: boolean;
  characters: Character[];
  msgChats: MsgChat[];
  msgOnlineChatIds: string[];
  mesaRole: MesaRole;
  mesaClientConnected: boolean;
  mesaMsgState: MesaMsgState;
  onShareToMsgChat?: (
    chatId: string,
    text: string,
    meta?: MusgaMsgMetaPayload
  ) => Promise<void> | void;
  onShareToMesaThread?: (
    threadKey: string,
    fromAccountId: string,
    text: string,
    meta?: MusgaMsgMetaPayload
  ) => Promise<void> | void;
  onShareToMesaGroup?: (
    groupId: string,
    senderAccountId: string,
    text: string,
    meta?: MusgaMsgMetaPayload
  ) => Promise<void> | void;
  onShareToChannel?: (
    text: string,
    meta?: MusgaMsgMetaPayload
  ) => Promise<void> | void;
  onShareTextToCharacter?: (
    characterId: string,
    text: string,
    senderName: string,
    target: 'notes' | 'events' | 'item'
  ) => Promise<void> | void;
  onShareTextToMesaFeed?: (
    text: string,
    senderName: string
  ) => Promise<void> | void;
  journalEntries?: SessionJournalEntry[];
  onShareTextToJournal?: (
    entryIdOrNew: string,
    text: string,
    senderName: string,
    target: JournalTextTarget
  ) => Promise<void> | void;
  onOpenView?: (view: AppView) => void;
  onNotify: (msg: string) => void;
}

type MsgTarget =
  | { kind: 'channel'; key: 'channel'; label: string }
  | { kind: 'mesa_group'; key: string; id: string; label: string; online: boolean }
  | {
      kind: 'mesa_thread';
      key: string;
      threadKey: string;
      accountA: string;
      accountB: string;
      label: string;
      online: boolean;
    }
  | { kind: 'msg_chat'; key: string; id: string; label: string; online: boolean };

function formatDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function getKindLabel(kind: MusgaTrack['kind']): string {
  return kind === 'sfx' ? 'Efeito' : 'Música';
}

function formatTrackAttributesLine(track: MusgaTrack): string {
  const parts: string[] = [getKindLabel(track.kind)];
  if (track.category && !(track.kind === 'sfx' && track.category === 'Efeito')) {
    parts.push(track.category);
  }
  if (track.duration > 0) {
    parts.push(formatDuration(track.duration));
  }
  const titlePart = track.artist ? `${track.title} — ${track.artist}` : track.title;
  return `♪ ${titlePart} [${parts.join(' · ')}]`;
}

function isTrackSendableToMsg(track: MusgaTrack): boolean {
  if (!isAudioDataUrl(track.audioDataUrl)) return false;
  return track.audioDataUrl.length <= MAX_AUDIO_DATA_URL_LEN;
}

export const MusgaEcosystemShareModal: React.FC<MusgaEcosystemShareModalProps> = ({
  tracks,
  onClose,
  msgEnabled,
  characters,
  msgChats,
  msgOnlineChatIds,
  mesaRole,
  mesaClientConnected,
  mesaMsgState,
  onShareToMsgChat,
  onShareToMesaThread,
  onShareToMesaGroup,
  onShareToChannel,
  onShareTextToCharacter,
  onShareTextToMesaFeed,
  journalEntries = [],
  onShareTextToJournal,
  onOpenView,
  onNotify,
}) => {
  const [busy, setBusy] = useState(false);
  const [scope, setScope] = useState<'app' | 'external'>('app');
  const [includeAttrs, setIncludeAttrs] = useState(true);
  const [customNote, setCustomNote] = useState('');
  const [selectedTargetKey, setSelectedTargetKey] = useState<string>('');
  const [selectedSenderId, setSelectedSenderId] = useState<string>('host');
  const [selectedCharId, setSelectedCharId] = useState<string>('');
  const [textTargetKind, setTextTargetKind] = useState<'notes' | 'events' | 'item'>('notes');
  const [selectedJournalId, setSelectedJournalId] = useState<string>(NEW_JOURNAL_ENTRY_ID);
  const [journalTarget, setJournalTarget] = useState<JournalTextTarget>('highlights');
  const [doneBanner, setDoneBanner] = useState<{ label: string; view?: AppView } | null>(null);

  const sortedJournalEntries = useMemo(
    () => sortJournalEntries(journalEntries),
    [journalEntries]
  );

  const trackList = useMemo(() => tracks ?? [], [tracks]);
  const isBatch = trackList.length > 1;
  const hasWebShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const hasWebmAudio = useMemo(
    () => trackList.some((t) => extractMimeFromDataUrl(t.audioDataUrl).includes('webm')),
    [trackList]
  );

  const { sendableTracks, oversizedTracks } = useMemo(() => {
    const ok: MusgaTrack[] = [];
    const over: MusgaTrack[] = [];
    for (const t of trackList) {
      if (isTrackSendableToMsg(t)) ok.push(t);
      else over.push(t);
    }
    return { sendableTracks: ok, oversizedTracks: over };
  }, [trackList]);

  const totalSize = useMemo(
    () => trackList.reduce((acc, t) => acc + (t.size || 0), 0),
    [trackList]
  );

  const accountsById = useMemo(() => {
    const map = new Map<string, MesaMsgState['accounts'][number]>();
    for (const acc of mesaMsgState.accounts) {
      map.set(acc.id, acc);
    }
    return map;
  }, [mesaMsgState.accounts]);

  const onlineChatIdSet = useMemo(() => new Set(msgOnlineChatIds), [msgOnlineChatIds]);

  const msgTargets = useMemo<MsgTarget[]>(() => {
    const list: MsgTarget[] = [];

    if (mesaRole === 'host') {
      if (onShareToChannel) {
        list.push({
          kind: 'channel',
          key: 'channel',
          label: 'Meta · Mestre (todos na Mesa)',
        });
      }
      if (onShareToMesaGroup) {
        for (const g of mesaMsgState.groups || []) {
          list.push({
            kind: 'mesa_group',
            key: `group:${g.id}`,
            id: g.id,
            label: g.name,
            online: true,
          });
        }
      }
      if (onShareToMesaThread) {
        for (const t of mesaMsgState.threads) {
          const accA = accountsById.get(t.accountA);
          const accB = accountsById.get(t.accountB);
          list.push({
            kind: 'mesa_thread',
            key: `thread:${t.key}`,
            threadKey: t.key,
            accountA: t.accountA,
            accountB: t.accountB,
            label: `${accA?.name || 'Conta A'} & ${accB?.name || 'Conta B'}`,
            online: true,
          });
        }
      }
    }

    if (onShareToMsgChat) {
      for (const c of msgChats) {
        const online =
          c.source === 'mesa' || c.source === 'group'
            ? mesaRole === 'client' && mesaClientConnected
            : onlineChatIdSet.has(c.id);
        list.push({
          kind: 'msg_chat',
          key: `chat:${c.id}`,
          id: c.id,
          label: c.name || (c.source === 'group' ? 'Grupo' : 'Conversa'),
          online,
        });
      }
    }

    return list;
  }, [
    accountsById,
    mesaClientConnected,
    mesaMsgState.groups,
    mesaMsgState.threads,
    mesaRole,
    msgChats,
    onlineChatIdSet,
    onShareToChannel,
    onShareToMesaGroup,
    onShareToMesaThread,
    onShareToMsgChat,
  ]);

  const activeTarget = useMemo(
    () => msgTargets.find((t) => t.key === selectedTargetKey) || msgTargets[0] || null,
    [msgTargets, selectedTargetKey]
  );

  const hostGroupSenderOptions = useMemo(() => {
    const opts: Array<{ id: string; label: string }> = [{ id: 'host', label: 'Mestre' }];
    for (const acc of mesaMsgState.accounts) {
      if (acc.kind === 'npc' || acc.isHostSelf) {
        opts.push({
          id: acc.id,
          label: acc.isHostSelf ? `${acc.name} (Eu)` : acc.name,
        });
      }
    }
    return opts;
  }, [mesaMsgState.accounts]);

  useEffect(() => {
    if (!tracks || tracks.length === 0) return;
    setScope('app');
    setDoneBanner(null);
    setIncludeAttrs(true);
    setCustomNote('');
    setSelectedTargetKey(msgTargets[0]?.key ?? '');
    setSelectedCharId(characters[0]?.id ?? '');
    setTextTargetKind('notes');
    setSelectedJournalId(sortedJournalEntries[0]?.id ?? NEW_JOURNAL_ENTRY_ID);
    setJournalTarget('highlights');
  }, [tracks, characters, msgTargets, sortedJournalEntries]);

  useEffect(() => {
    if (!activeTarget) return;
    if (activeTarget.kind === 'mesa_thread') {
      const hostSelf = mesaMsgState.accounts.find(
        (a) =>
          a.isHostSelf &&
          (a.id === activeTarget.accountA || a.id === activeTarget.accountB)
      );
      setSelectedSenderId(hostSelf?.id || activeTarget.accountA);
    } else if (activeTarget.kind === 'mesa_group') {
      setSelectedSenderId('host');
    }
  }, [activeTarget, mesaMsgState.accounts]);

  if (!tracks || tracks.length === 0) return null;

  const buildMsgCaption = (track: MusgaTrack, includeCustomNote: boolean): string => {
    const lines: string[] = [];
    if (includeAttrs) {
      lines.push(formatTrackAttributesLine(track));
    }
    if (includeCustomNote && customNote.trim()) {
      lines.push(customNote.trim());
    }
    return lines.join('\n');
  };

  const buildSummaryReference = (): string => {
    const lines = trackList.map((t) => formatTrackAttributesLine(t));
    if (customNote.trim()) {
      lines.push(customNote.trim());
    }
    return lines.join('\n');
  };

  const runAction = async (
    fn: () => Promise<void> | void,
    feedback: string,
    targetView?: AppView
  ) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
      setDoneBanner({ label: feedback, view: targetView });
      onNotify(feedback);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Não foi possível concluir a ação.');
    } finally {
      setBusy(false);
    }
  };

  const handleSendToMsg = async () => {
    if (!activeTarget) {
      throw new Error('Escolha um destino no MSG.');
    }
    if (activeTarget.kind === 'msg_chat' && !activeTarget.online) {
      throw new Error('Esta conversa está offline. Conecte-se para enviar áudios.');
    }
    if (sendableTracks.length === 0) {
      throw new Error('Os áudios selecionados excedem o limite de 4 MB do MSG.');
    }

    for (let i = 0; i < sendableTracks.length; i++) {
      const track = sendableTracks[i];
      const text = buildMsgCaption(track, i === 0);
      const meta: MusgaMsgMetaPayload = {
        audioDataUrl: track.audioDataUrl,
        audioDuration: sanitizeAudioDuration(track.duration),
        forwardedFrom: 'Musga',
      };

      if (activeTarget.kind === 'channel') {
        await onShareToChannel?.(text, meta);
      } else if (activeTarget.kind === 'mesa_group') {
        await onShareToMesaGroup?.(activeTarget.id, selectedSenderId || 'host', text, meta);
      } else if (activeTarget.kind === 'mesa_thread') {
        await onShareToMesaThread?.(
          activeTarget.threadKey,
          selectedSenderId || activeTarget.accountA,
          text,
          meta
        );
      } else if (activeTarget.kind === 'msg_chat') {
        await onShareToMsgChat?.(activeTarget.id, text, meta);
      }

      if (i < sendableTracks.length - 1) {
        await new Promise((resolve) => setTimeout(resolve, 45));
      }
    }
  };

  const channelTargets = msgTargets.filter((t) => t.kind === 'channel');
  const groupTargets = msgTargets.filter((t) => t.kind === 'mesa_group');
  const threadTargets = msgTargets.filter((t) => t.kind === 'mesa_thread');
  const chatTargets = msgTargets.filter((t) => t.kind === 'msg_chat');

  const canSendMsgNow =
    Boolean(activeTarget) &&
    sendableTracks.length > 0 &&
    (activeTarget?.kind !== 'msg_chat' || activeTarget.online);

  return (
    <div
      className="fixed inset-0 z-[78] flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Compartilhar áudio no Yuki"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[86dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-[var(--bg-surface)] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--divider)] px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-[var(--text-primary)]">
              <Share2 className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Compartilhar
              </h3>
              <p className="truncate text-[11px] text-[var(--text-secondary)]">
                {isBatch
                  ? `Envie ${trackList.length} áudios para o Yuki ou para fora do app`
                  : 'Envie este áudio para o Yuki ou para fora do app'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
            aria-label="Fechar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Selected audio attributes summary (no covers) */}
        <div className="border-b border-[var(--divider)] bg-[var(--bg-subtle)]/50 px-5 py-3">
          <div className="mb-1.5 flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
            <span className="font-medium text-[var(--text-primary)]">
              {isBatch
                ? `${trackList.length} áudios selecionados`
                : 'Áudio selecionado'}
            </span>
            <span className="font-mono-num">{formatBytes(totalSize)}</span>
          </div>
          <div className="max-h-28 space-y-1.5 overflow-y-auto pr-1">
            {trackList.map((track) => {
              const overLimit = !isTrackSendableToMsg(track);
              return (
                <div
                  key={track.id}
                  className="flex items-center gap-2.5 rounded-lg bg-[var(--bg-surface)] px-2.5 py-2 text-xs"
                >
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
                    {track.kind === 'sfx' ? (
                      <Zap className="h-3.5 w-3.5" />
                    ) : (
                      <Headphones className="h-3.5 w-3.5" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-[var(--text-primary)]">
                      {track.title}
                    </div>
                    <div className="truncate text-[11px] text-[var(--text-secondary)]">
                      {track.artist ? `${track.artist} · ` : ''}
                      {getKindLabel(track.kind)}
                      {track.category && !(track.kind === 'sfx' && track.category === 'Efeito')
                        ? ` · ${track.category}`
                        : ''}
                      {' · '}
                      <span className="font-mono-num">{formatDuration(track.duration)}</span>
                      {' · '}
                      <span className="font-mono-num">{formatBytes(track.size)}</span>
                    </div>
                  </div>
                  {overLimit && (
                    <span
                      title={`Excede o limite de ${formatBytes(MAX_AUDIO_BYTES)} para envio no MSG`}
                      className="shrink-0 rounded-md bg-[var(--warn-bg)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--warn)]"
                    >
                      &gt; 4 MB
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Success inline shortcut banner */}
        {doneBanner && (
          <div className="flex items-center justify-between gap-2 border-b border-[var(--divider)] bg-[var(--ok-bg)] px-5 py-2.5 text-xs">
            <span className="flex min-w-0 items-center gap-1.5 font-medium text-[var(--ok)]">
              <Check className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{doneBanner.label}</span>
            </span>
            {doneBanner.view && onOpenView && (
              <button
                type="button"
                onClick={() => {
                  const target = doneBanner.view!;
                  onClose();
                  onOpenView(target);
                }}
                className="shrink-0 rounded-lg bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:opacity-85 transition-opacity"
              >
                Abrir{' '}
                {doneBanner.view === 'msg'
                  ? 'MSG'
                  : doneBanner.view === 'mesa'
                  ? 'Mesa'
                  : doneBanner.view === 'journal'
                  ? 'Diário'
                  : 'Fichas'}
              </button>
            )}
          </div>
        )}

        {/* Scope toggle: No Yuki vs Fora do app */}
        <div className="border-b border-[var(--divider)] px-5 py-2.5">
          <div className="grid grid-cols-2 rounded-xl bg-[var(--bg-subtle)] p-1">
            <button
              type="button"
              onClick={() => {
                setScope('app');
                setDoneBanner(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-colors ${
                scope === 'app'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Share2 className="h-3.5 w-3.5" />
              No Yuki
            </button>
            <button
              type="button"
              onClick={() => {
                setScope('external');
                setDoneBanner(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-colors ${
                scope === 'external'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Fora do app
            </button>
          </div>
        </div>

        {/* Destinations */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {scope === 'external' ? (
            <section className="space-y-3 rounded-xl bg-[var(--bg-subtle)] p-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                  <ExternalLink className="h-4 w-4" />
                  <span>Compartilhar fora do Yuki</span>
                </div>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  {hasWebShare
                    ? 'Abra o menu nativo do aparelho para enviar os áudios para outros apps, ou copie as informações / baixe os arquivos abaixo.'
                    : 'Seu navegador não oferece menu nativo de compartilhamento aqui — use os botões de copiar ou baixar abaixo.'}
                </p>
              </div>

              {hasWebShare && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    if (busy) return;
                    setBusy(true);
                    try {
                      const files = trackList.map((track) =>
                        buildShareFileFromDataUrl(
                          track.audioDataUrl,
                          track.title || 'audio-musga',
                          'mp3'
                        )
                      );
                      const summaryText = buildSummaryReference();
                      const canShareFiles =
                        files.length > 0 &&
                        typeof navigator.canShare === 'function' &&
                        navigator.canShare({ files });

                      if (canShareFiles) {
                        await navigator.share({
                          files,
                          text: summaryText || undefined,
                        });
                      } else if (summaryText) {
                        await navigator.share({ text: summaryText });
                        onNotify(
                          'Informações compartilhadas. Para enviar os arquivos de áudio neste aparelho, use "Baixar".'
                        );
                      } else {
                        onNotify(
                          'Este navegador não permite compartilhar estes arquivos direto. Use "Baixar".'
                        );
                      }
                    } catch (err) {
                      const name = (err as { name?: string })?.name;
                      if (name !== 'AbortError') {
                        onNotify(
                          'Não foi possível abrir o menu de compartilhamento. Use copiar ou baixar abaixo.'
                        );
                      }
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50 transition-colors"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  {isBatch
                    ? `Abrir menu (${trackList.length} áudios)`
                    : 'Abrir menu de compartilhamento'}
                </button>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void runAction(async () => {
                      await navigator.clipboard.writeText(buildSummaryReference());
                    }, isBatch ? 'Lista de áudios copiada.' : 'Informações do áudio copiadas.')
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] disabled:opacity-50 transition-colors"
                >
                  <Copy className="h-3.5 w-3.5" />
                  {isBatch ? 'Copiar lista' : 'Copiar informações'}
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void runAction(
                      async () => {
                        for (let i = 0; i < trackList.length; i++) {
                          const track = trackList[i];
                          downloadDataUrl(
                            track.audioDataUrl,
                            track.title || `audio-musga-${i + 1}`,
                            'mp3'
                          );
                          if (i < trackList.length - 1) {
                            await new Promise((resolve) => setTimeout(resolve, 180));
                          }
                        }
                      },
                      isBatch
                        ? `${trackList.length} áudios baixados.`
                        : 'Áudio baixado.'
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] disabled:opacity-50 transition-colors"
                >
                  <Download className="h-3.5 w-3.5" />
                  {isBatch ? `Baixar ${trackList.length} áudios` : 'Baixar áudio'}
                </button>
              </div>

              {(hasWebmAudio || hasWebShare) && (
                <div className="space-y-1 pt-1 text-[11px] text-[var(--text-muted)]">
                  {hasWebShare && (
                    <p>
                      Se o app externo ignorar o texto ao enviar {isBatch ? 'os arquivos' : 'o arquivo'}, use &ldquo;{isBatch ? 'Copiar lista' : 'Copiar informações'}&rdquo;.
                    </p>
                  )}
                  {hasWebmAudio && (
                    <p>
                      Arquivos .webm podem não tocar direto em alguns apps no iPhone.
                    </p>
                  )}
                </div>
              )}
            </section>
          ) : (
          <>
          {/* Shared optional note */}
          <div className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-2.5">
            <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
              Observação opcional
            </label>
            <input
              type="text"
              value={customNote}
              onChange={(e) => setCustomNote(e.target.value)}
              placeholder="Ex.: Tema da taverna, pista sonora, tocar no combate..."
              className="w-full rounded-lg bg-[var(--bg-surface)] px-3 py-2 text-xs"
            />
            <label className="flex cursor-pointer items-center gap-2 text-[11px] text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={includeAttrs}
                onChange={(e) => setIncludeAttrs(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-[var(--accent)]"
              />
              <span>Incluir atributos do áudio (título, autor, tipo, categoria e duração) no MSG</span>
            </label>
          </div>

          {/* 1. Audio(s) -> MSG */}
          <section className="space-y-3 rounded-xl bg-[var(--bg-subtle)] p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
              <MessageSquare className="h-4 w-4" />
              <span>
                {isBatch ? 'Enviar áudios para o MSG' : 'Enviar áudio para o MSG'}
              </span>
            </div>

            {!msgEnabled ? (
              <p className="text-[11px] text-[var(--text-secondary)]">
                Ative o plugin MSG na aba Plugins para enviar áudios diretamente nas conversas, grupos ou Canal do Mestre.
              </p>
            ) : msgTargets.length === 0 ? (
              <p className="text-[11px] text-[var(--text-secondary)]">
                Nenhuma conversa ou canal disponível ainda. Inicie um chat no MSG ou abra uma Mesa para enviar áudios.
              </p>
            ) : (
              <div className="space-y-2.5">
                {oversizedTracks.length > 0 && (
                  <div className="flex items-start gap-2 rounded-lg bg-[var(--warn-bg)] px-3 py-2 text-[11px] text-[var(--warn)]">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      {sendableTracks.length === 0
                        ? `O MSG aceita áudios de até ${formatBytes(MAX_AUDIO_BYTES)}. Nenhum áudio selecionado cabe nesse limite — você ainda pode salvar a referência em Fichas ou no Diário da Mesa.`
                        : `${oversizedTracks.length} ${oversizedTracks.length === 1 ? 'áudio passa' : 'áudios passam'} de 4 MB e ${oversizedTracks.length === 1 ? 'será ignorado' : 'serão ignorados'} no envio ao MSG.`}
                    </span>
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-[11px] text-[var(--text-secondary)]">
                    Destino
                  </label>
                  <TonalSelect
                    value={activeTarget?.key ?? ''}
                    onChange={(val) => setSelectedTargetKey(val)}
                    surface="surface"
                    size="sm"
                    className="w-full font-medium"
                    groups={[
                      ...(channelTargets.length > 0
                        ? [
                            {
                              label: 'Canal',
                              options: channelTargets.map((t) => ({
                                value: t.key,
                                label: t.label,
                              })),
                            },
                          ]
                        : []),
                      ...(groupTargets.length > 0
                        ? [
                            {
                              label: 'Grupos da Mesa',
                              options: groupTargets.map((t) => ({
                                value: t.key,
                                label: t.label,
                              })),
                            },
                          ]
                        : []),
                      ...(threadTargets.length > 0
                        ? [
                            {
                              label: 'Conversas da Mesa',
                              options: threadTargets.map((t) => ({
                                value: t.key,
                                label: t.label,
                              })),
                            },
                          ]
                        : []),
                      ...(chatTargets.length > 0
                        ? [
                            {
                              label: 'Conversas do MSG',
                              options: chatTargets.map((t) => ({
                                value: t.key,
                                label: `${t.label}${!t.online ? ' (offline)' : ''}`,
                              })),
                            },
                          ]
                        : []),
                    ]}
                  />
                </div>

                {activeTarget?.kind === 'mesa_group' && hostGroupSenderOptions.length > 1 && (
                  <div>
                    <label className="mb-1 block text-[11px] text-[var(--text-secondary)]">
                      Enviar como
                    </label>
                    <TonalSelect
                      value={selectedSenderId}
                      onChange={(val) => setSelectedSenderId(val)}
                      surface="surface"
                      size="sm"
                      className="w-full font-medium"
                      options={hostGroupSenderOptions.map((opt) => ({
                        value: opt.id,
                        label: opt.label,
                      }))}
                    />
                  </div>
                )}

                {activeTarget?.kind === 'mesa_thread' && (
                  <div>
                    <label className="mb-1 block text-[11px] text-[var(--text-secondary)]">
                      Enviar como
                    </label>
                    <TonalSelect
                      value={selectedSenderId}
                      onChange={(val) => setSelectedSenderId(val)}
                      surface="surface"
                      size="sm"
                      className="w-full font-medium"
                      options={[
                        {
                          value: activeTarget.accountA,
                          label: accountsById.get(activeTarget.accountA)?.name || 'Conta A',
                        },
                        {
                          value: activeTarget.accountB,
                          label: accountsById.get(activeTarget.accountB)?.name || 'Conta B',
                        },
                      ]}
                    />
                  </div>
                )}

                {activeTarget?.kind === 'msg_chat' && !activeTarget.online && (
                  <p className="text-[11px] text-[var(--warn)]">
                    Esta conversa está desconectada no momento. Reconecte no MSG ou na Mesa para enviar.
                  </p>
                )}

                <button
                  type="button"
                  disabled={busy || !canSendMsgNow}
                  onClick={() => {
                    const count = sendableTracks.length;
                    const destName = activeTarget?.label || 'MSG';
                    void runAction(
                      handleSendToMsg,
                      count === 1
                        ? `Áudio enviado para ${destName}.`
                        : `${count} áudios enviados para ${destName}.`,
                      'msg'
                    );
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-2 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50 transition-colors"
                >
                  <Send className="h-3.5 w-3.5" />
                  {sendableTracks.length <= 1
                    ? 'Enviar áudio'
                    : `Enviar ${sendableTracks.length} áudios`}
                </button>
              </div>
            )}
          </section>

          {/* 2. Audio reference -> Character sheet */}
          <section className="space-y-3 rounded-xl bg-[var(--bg-subtle)] p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
              <FileText className="h-4 w-4" />
              <span>Salvar referência em Ficha de Personagem</span>
            </div>

            {characters.length === 0 ? (
              <p className="text-[11px] text-[var(--text-secondary)]">
                Crie um personagem na aba Fichas para registrar trilhas, pistas sonoras ou referências.
              </p>
            ) : (
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <TonalSelect
                    value={selectedCharId}
                    onChange={(val) => setSelectedCharId(val)}
                    surface="surface"
                    size="sm"
                    className="w-full font-medium"
                    options={characters.map((c) => ({
                      value: c.id,
                      label: c.name || 'Sem nome',
                    }))}
                  />

                  <TonalSelect
                    value={textTargetKind}
                    onChange={(val) =>
                      setTextTargetKind(val as 'notes' | 'events' | 'item')
                    }
                    surface="surface"
                    size="sm"
                    className="w-full font-medium"
                    options={[
                      { value: 'notes', label: 'Anotações / Pistas' },
                      { value: 'events', label: 'Eventos / Histórico' },
                      { value: 'item', label: 'Item de Inventário' },
                    ]}
                  />
                </div>

                <button
                  type="button"
                  disabled={busy || !selectedCharId || !onShareTextToCharacter}
                  onClick={() => {
                    const target = characters.find((c) => c.id === selectedCharId);
                    void runAction(
                      async () => {
                        if (textTargetKind === 'item' && isBatch) {
                          for (let i = 0; i < trackList.length; i++) {
                            await onShareTextToCharacter?.(
                              selectedCharId,
                              formatTrackAttributesLine(trackList[i]),
                              'Musga',
                              'item'
                            );
                            if (i < trackList.length - 1) {
                              await new Promise((resolve) => setTimeout(resolve, 40));
                            }
                          }
                        } else {
                          await onShareTextToCharacter?.(
                            selectedCharId,
                            buildSummaryReference(),
                            'Musga',
                            textTargetKind
                          );
                        }
                      },
                      isBatch
                        ? `Referências salvas em ${target?.name || 'Ficha'}.`
                        : `Referência salva em ${target?.name || 'Ficha'}.`,
                      'list'
                    );
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] disabled:opacity-50 transition-colors"
                >
                  <FileText className="h-3.5 w-3.5" />
                  {isBatch
                    ? `Salvar ${trackList.length} referências na ficha`
                    : 'Salvar referência na ficha'}
                </button>
              </div>
            )}
          </section>

          {/* 3. Audio cue -> Mesa Feed (Host only) */}
          {mesaRole === 'host' && onShareTextToMesaFeed && (
            <section className="space-y-2.5 rounded-xl bg-[var(--bg-subtle)] p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                <Radio className="h-4 w-4 text-[var(--ok)]" />
                <span>Diário da Mesa</span>
              </div>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Publica os atributos {isBatch ? 'dos áudios selecionados' : 'deste áudio'} no feed ao vivo da aba Mesa para os jogadores conectados.
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void runAction(
                    () => onShareTextToMesaFeed(buildSummaryReference(), 'Musga'),
                    'Publicado no Diário da Mesa.',
                    'mesa'
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] disabled:opacity-50 transition-colors"
              >
                <Radio className="h-3.5 w-3.5" />
                Publicar no Diário da Mesa
              </button>
            </section>
          )}

          {/* 4. Audio cue -> Session Journal */}
          {onShareTextToJournal && (
            <section className="space-y-3 rounded-xl bg-[var(--bg-subtle)] p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                <NotebookPen className="h-4 w-4" />
                <span>Registrar no Diário de Sessão</span>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <TonalSelect
                  value={selectedJournalId}
                  onChange={(val) => setSelectedJournalId(val)}
                  surface="surface"
                  size="sm"
                  className="w-full font-medium"
                  options={[
                    ...sortedJournalEntries.map((entry) => ({
                      value: entry.id,
                      label: `${
                        entry.sessionNumber
                          ? `#${String(entry.sessionNumber).padStart(2, '0')} · `
                          : ''
                      }${entry.title.trim() || 'Sem título'}`,
                    })),
                    { value: NEW_JOURNAL_ENTRY_ID, label: '+ Criar nova sessão' },
                  ]}
                />

                <TonalSelect
                  value={journalTarget}
                  onChange={(val) => setJournalTarget(val as JournalTextTarget)}
                  surface="surface"
                  size="sm"
                  className="w-full font-medium"
                  options={[
                    { value: 'highlights', label: 'Acontecimentos e pistas' },
                    { value: 'summary', label: 'Resumo da sessão' },
                    { value: 'loot', label: 'Recompensas / Loot' },
                    { value: 'nextSteps', label: 'Próxima sessão' },
                  ]}
                />
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  const chosen = sortedJournalEntries.find((e) => e.id === selectedJournalId);
                  void runAction(
                    () =>
                      onShareTextToJournal(
                        selectedJournalId,
                        buildSummaryReference(),
                        'Musga',
                        journalTarget
                      ),
                    selectedJournalId === NEW_JOURNAL_ENTRY_ID
                      ? 'Salvo em nova sessão no Diário.'
                      : `Registrado em "${chosen?.title.trim() || 'Sessão'}".`,
                    'journal'
                  );
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] disabled:opacity-50 transition-colors"
              >
                <NotebookPen className="h-3.5 w-3.5" />
                Registrar no Diário
              </button>
            </section>
          )}
          </>
          )}
        </div>
      </div>
    </div>
  );
};
