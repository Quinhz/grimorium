import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  MessageSquare,
  NotebookPen,
  Radio,
  Send,
  Share2,
  X,
} from 'lucide-react';
import type {
  AppView,
  Character,
  MesaMsgState,
  MesaRole,
  MsgChat,
  SessionJournalEntry,
  ZaiNote,
} from '../types';
import {
  buildJournalShareText,
  downloadJournalMarkdown,
  formatJournalDate,
} from '../utils/journalStorage';
import { sanitizeFilename } from '../utils/externalShare';
import {
  buildZaiNoteMarkdownFile,
  buildZaiNoteShareText,
  downloadZaiNoteMarkdown,
} from '../utils/zaiStorage';
import { TonalSelect } from './TonalSelect';
import { ZaiLogo } from './ZaiLogo';

interface JournalEcosystemShareModalProps {
  entry: SessionJournalEntry | null;
  zaiNote?: { note: ZaiNote; folderName?: string | null } | null;
  onClose: () => void;
  msgEnabled: boolean;
  characters: Character[];
  msgChats: MsgChat[];
  msgOnlineChatIds: string[];
  mesaRole: MesaRole;
  mesaClientConnected: boolean;
  mesaMsgState: MesaMsgState;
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
  onShareTextToMesaFeed?: (
    text: string,
    senderName: string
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

export const JournalEcosystemShareModal: React.FC<JournalEcosystemShareModalProps> = ({
  entry,
  zaiNote = null,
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
  onOpenView,
  onNotify,
}) => {
  const [busy, setBusy] = useState(false);
  const [scope, setScope] = useState<'app' | 'external'>('app');
  const [contentMode, setContentMode] = useState<'full' | 'summary'>('full');
  const [selectedTargetKey, setSelectedTargetKey] = useState<string>('');
  const [selectedSenderId, setSelectedSenderId] = useState<string>('host');
  const [selectedCharId, setSelectedCharId] = useState<string>('');
  const [textTargetKind, setTextTargetKind] = useState<'notes' | 'events' | 'item'>('events');
  const [doneBanner, setDoneBanner] = useState<{ label: string; view?: AppView } | null>(null);

  const hasWebShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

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
    if (!entry && !zaiNote) return;
    setScope('app');
    setContentMode('full');
    setDoneBanner(null);
    setSelectedTargetKey(msgTargets[0]?.key ?? '');
    setSelectedCharId(entry?.characterIds[0] ?? characters[0]?.id ?? '');
    setTextTargetKind(zaiNote ? 'notes' : 'events');
  }, [entry, zaiNote, characters, msgTargets]);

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

  if (!entry && !zaiNote) return null;

  const isZaiMode = Boolean(zaiNote && !entry);
  const sourceLabel = isZaiMode ? 'Zai' : 'Diário';

  const buildPayloadText = (markdown = false): string => {
    if (zaiNote && !entry) {
      return buildZaiNoteShareText(zaiNote.note, markdown, zaiNote.folderName);
    }
    if (!entry) return '';
    if (contentMode === 'summary') {
      const title = entry.title.trim() || 'Registro de sessão';
      const body = entry.summary.trim() || entry.highlights.trim();
      const head = markdown ? `# ${title}` : title;
      return body ? `${head}\n${body}` : head;
    }
    return buildJournalShareText(entry, characters, markdown);
  };

  const buildMarkdownShareFile = (): File => {
    if (zaiNote && !entry) {
      return buildZaiNoteMarkdownFile(zaiNote.note, zaiNote.folderName);
    }
    const md = buildPayloadText(true);
    const baseName = sanitizeFilename(
      entry?.title || (entry?.sessionNumber ? `sessao-${entry.sessionNumber}` : 'diario-sessao'),
      'diario-sessao'
    );
    return new File([md], `${baseName}.md`, { type: 'text/markdown;charset=utf-8' });
  };

  const shareTitle = isZaiMode
    ? zaiNote!.note.title.trim() || 'Nota do Zai'
    : entry!.title.trim() || 'Diário de sessão';

  const canShareMdFile = (() => {
    if (!hasWebShare || typeof navigator.canShare !== 'function') return false;
    try {
      return navigator.canShare({ files: [buildMarkdownShareFile()] });
    } catch {
      return false;
    }
  })();

  const payloadPreview = buildPayloadText(false);
  const canSendMsgNow =
    Boolean(activeTarget) &&
    Boolean(payloadPreview.trim()) &&
    (activeTarget?.kind !== 'msg_chat' || activeTarget.online);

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
    if (!activeTarget) throw new Error('Escolha um destino no MSG.');
    if (activeTarget.kind === 'msg_chat' && !activeTarget.online) {
      throw new Error('Esta conversa está offline. Conecte-se para enviar.');
    }
    const text = buildPayloadText(false).trim();
    if (!text) throw new Error('Nada para enviar.');

    if (activeTarget.kind === 'channel') {
      await onShareToChannel?.(text);
    } else if (activeTarget.kind === 'mesa_group') {
      await onShareToMesaGroup?.(activeTarget.id, selectedSenderId || 'host', text);
    } else if (activeTarget.kind === 'mesa_thread') {
      await onShareToMesaThread?.(
        activeTarget.threadKey,
        selectedSenderId || activeTarget.accountA,
        text
      );
    } else if (activeTarget.kind === 'msg_chat') {
      await onShareToMsgChat?.(activeTarget.id, text);
    }
  };

  const channelTargets = msgTargets.filter((t) => t.kind === 'channel');
  const groupTargets = msgTargets.filter((t) => t.kind === 'mesa_group');
  const threadTargets = msgTargets.filter((t) => t.kind === 'mesa_thread');
  const chatTargets = msgTargets.filter((t) => t.kind === 'msg_chat');

  return (
    <div
      className="fixed inset-0 z-[78] flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Compartilhar registro do Diário"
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
                {isZaiMode
                  ? 'Envie esta nota do Zai para o Yuki ou exporte como Markdown (.md)'
                  : 'Envie este registro para o Yuki ou para fora do app'}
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

        {/* Selected entry / Zai note preview */}
        <div className="border-b border-[var(--divider)] bg-[var(--bg-subtle)]/50 px-5 py-3 space-y-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-surface)] text-[var(--text-secondary)]">
              {isZaiMode ? (
                <ZaiLogo className="h-4 w-4" />
              ) : (
                <NotebookPen className="h-4 w-4" />
              )}
            </div>
            <div className="min-w-0 flex-1 text-xs">
              <div className="truncate font-medium text-[var(--text-primary)]">
                {isZaiMode
                  ? zaiNote!.note.title.trim() || 'Nota sem título'
                  : `${entry!.sessionNumber ? `#${String(entry!.sessionNumber).padStart(2, '0')} · ` : ''}${entry!.title.trim() || 'Sessão sem título'}`}
              </div>
              <div className="truncate text-[11px] text-[var(--text-secondary)]">
                {isZaiMode ? (
                  <>
                    {zaiNote!.folderName?.trim() ? `${zaiNote!.folderName.trim()} · ` : ''}
                    {zaiNote!.note.content.trim()
                      ? `${zaiNote!.note.content.trim().split(/\s+/).length} palavras`
                      : 'Nota vazia'}
                  </>
                ) : (
                  <>
                    {formatJournalDate(entry!.date)}
                    {entry!.campaign.trim() ? ` · ${entry!.campaign.trim()}` : ''}
                  </>
                )}
              </div>
            </div>
          </div>

          {!isZaiMode && (
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-[var(--bg-surface)] p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setContentMode('full')}
                className={`rounded-md py-1 font-medium transition-colors ${
                  contentMode === 'full'
                    ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Registro completo
              </button>
              <button
                type="button"
                onClick={() => setContentMode('summary')}
                className={`rounded-md py-1 font-medium transition-colors ${
                  contentMode === 'summary'
                    ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Apenas resumo
              </button>
            </div>
          )}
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
                    ? 'Envie o resumo para outros apps pelo menu do aparelho, copie ou baixe como Markdown (.md).'
                    : 'Copie o resumo formatado ou baixe como arquivo Markdown (.md).'}
                </p>
              </div>

              {hasWebShare && (
                <div className="flex flex-col gap-2">
                  {canShareMdFile && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        if (busy) return;
                        setBusy(true);
                        try {
                          await navigator.share({
                            title: shareTitle,
                            files: [buildMarkdownShareFile()],
                          });
                        } catch (err) {
                          if ((err as { name?: string })?.name !== 'AbortError') {
                            onNotify('Não foi possível compartilhar o arquivo .md direto. Tente copiar ou baixar.');
                          }
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50 transition-colors"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      Compartilhar arquivo .md
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      if (busy) return;
                      setBusy(true);
                      try {
                        await navigator.share({
                          title: shareTitle,
                          text: buildPayloadText(isZaiMode),
                        });
                      } catch (err) {
                        if ((err as { name?: string })?.name !== 'AbortError') {
                          onNotify('Não foi possível abrir o menu de compartilhamento.');
                        }
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className={`inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs font-medium disabled:opacity-50 transition-colors ${
                      canShareMdFile
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]'
                        : 'bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]'
                    }`}
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    {canShareMdFile ? 'Compartilhar como texto' : 'Abrir menu de compartilhamento'}
                  </button>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void runAction(async () => {
                      await navigator.clipboard.writeText(buildPayloadText(false));
                    }, isZaiMode ? 'Nota copiada.' : 'Resumo copiado.')
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] disabled:opacity-50 transition-colors"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copiar texto
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void runAction(async () => {
                      await navigator.clipboard.writeText(buildPayloadText(true));
                    }, 'Markdown copiado.')
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] disabled:opacity-50 transition-colors"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copiar Markdown
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void runAction(() => {
                      if (zaiNote && !entry) {
                        downloadZaiNoteMarkdown(zaiNote.note, zaiNote.folderName);
                      } else if (entry) {
                        downloadJournalMarkdown(entry, characters);
                      }
                    }, 'Arquivo .md baixado.')
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] disabled:opacity-50 transition-colors"
                >
                  <Download className="h-3.5 w-3.5" />
                  Baixar .md
                </button>
              </div>
            </section>
          ) : (
            <>
              {/* 1. MSG */}
              <section className="space-y-3 rounded-xl bg-[var(--bg-subtle)] p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                  <MessageSquare className="h-4 w-4" />
                  <span>Enviar para o MSG</span>
                </div>

                {!msgEnabled ? (
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Ative o plugin MSG na aba Plugins para enviar resumos direto nas conversas, grupos ou Canal do Mestre.
                  </p>
                ) : msgTargets.length === 0 ? (
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Nenhuma conversa ou canal disponível ainda. Inicie um chat no MSG ou abra uma Mesa para enviar.
                  </p>
                ) : (
                  <div className="space-y-2.5">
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
                        const destName = activeTarget?.label || 'MSG';
                        void runAction(
                          handleSendToMsg,
                          `Registro enviado para ${destName}.`,
                          'msg'
                        );
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-2 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50 transition-colors"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Enviar para o MSG
                    </button>
                  </div>
                )}
              </section>

              {/* 2. Character sheet */}
              <section className="space-y-3 rounded-xl bg-[var(--bg-subtle)] p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                  <FileText className="h-4 w-4" />
                  <span>Salvar em Ficha de Personagem</span>
                </div>

                {characters.length === 0 ? (
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Crie um personagem na aba Fichas para vincular este resumo.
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
                          { value: 'events', label: 'Eventos / Histórico' },
                          { value: 'notes', label: 'Anotações / Pistas' },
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
                          () =>
                            onShareTextToCharacter?.(
                              selectedCharId,
                              buildPayloadText(false),
                              sourceLabel,
                              textTargetKind
                            ),
                          `Salvo em ${target?.name || 'Ficha'}.`,
                          'list'
                        );
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] disabled:opacity-50 transition-colors"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      Salvar na ficha
                    </button>
                  </div>
                )}
              </section>

              {/* 3. Mesa Feed (Host only) */}
              {mesaRole === 'host' && onShareTextToMesaFeed && (
                <section className="space-y-2.5 rounded-xl bg-[var(--bg-subtle)] p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                    <Radio className="h-4 w-4 text-[var(--ok)]" />
                    <span>Feed da Mesa</span>
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Publica este conteúdo no feed ao vivo da aba Mesa para os jogadores conectados.
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void runAction(
                        () => onShareTextToMesaFeed(buildPayloadText(false), sourceLabel),
                        'Publicado no feed da Mesa.',
                        'mesa'
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] disabled:opacity-50 transition-colors"
                  >
                    <Radio className="h-3.5 w-3.5" />
                    Publicar na Mesa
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
